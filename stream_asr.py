"""
流式语音识别封装（sherpa-onnx streaming zipformer）
- 边喂音频边出字，首字延迟约 0.1-0.3 秒
- 支持中/英/日等 8 种语言，模型自动判断
- 端点检测（静音断句）后输出完整句子并重置会话
"""
import glob
import os
import re
import threading


def normalize_case(text):
    """把模型输出的全大写英文转成正常大小写（保留常见缩写和中文/日文）"""
    if not text:
        return text
    # 该模型 beam search 偶尔在句首吐出单个字母杂音（如 "H持ち主..."），清掉
    text = re.sub(r"^[A-Za-z](?=[\u3040-\u9fff])", "", text)

    # 常见缩写保持全大写
    acronyms = {"I", "AI", "USA", "UK", "EU", "UN", "NASA", "BBC", "CNN", "OK",
                "TV", "PC", "CPU", "GPU", "URL", "HTTP", "JSON", "API", "ID", "US"}

    # 判断：如果文本里大部分英文单词是全大写，才整体转换（避免误伤正常大小写文本）
    words = re.findall(r"[A-Za-z]{2,}", text)
    if not words:
        return text
    upper_count = sum(1 for w in words if w.isupper())
    if upper_count < len(words) * 0.6:
        return text

    # 句子式：整体小写，句首大写；常见缩写保持全大写
    def fix_word(m):
        w = m.group(0)
        if w.upper() in acronyms:
            return w.upper()
        return w.lower()

    text = re.sub(r"\b[A-Za-z]+\b", fix_word, text)
    # 句首字母大写（跳过缩写）
    m = re.search(r"[A-Za-z]", text)
    if m:
        first = m.group(0)
        word_end = m.end()
        while word_end < len(text) and text[word_end].isalpha():
            word_end += 1
        word = text[m.start():word_end]
        if word.upper() not in acronyms:
            text = text[:m.start()] + first.upper() + text[m.start() + 1:]
    return text

MODEL_DIR = os.environ.get(
    "LOCALCHAT_STREAM_ASR_DIR",
    os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "sherpa-models", "multilingual"),
)

_recognizer = None
_lock = threading.Lock()
HOTWORDS_FILE = os.environ.get(
    "LOCALCHAT_HOTWORDS",
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "hotwords.txt"),
)


def _has_hotwords():
    """检查热词文件是否有实际词条（忽略注释/空行）"""
    try:
        with open(HOTWORDS_FILE, encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith("#"):
                    return True
    except Exception:
        pass
    return False


def get_recognizer():
    """懒加载识别器（模型约 320MB，加载需 1-2 秒）"""
    global _recognizer
    with _lock:
        if _recognizer is None:
            import sherpa_onnx
            enc = glob.glob(os.path.join(MODEL_DIR, "encoder-*.onnx"))[0]
            dec = glob.glob(os.path.join(MODEL_DIR, "decoder-*.onnx"))[0]
            join = glob.glob(os.path.join(MODEL_DIR, "joiner-*.onnx"))[0]
            # 热词需要 modified_beam_search；实测比 greedy 稍慢但更准
            kwargs = dict(
                tokens=os.path.join(MODEL_DIR, "tokens.txt"),
                encoder=enc, decoder=dec, joiner=join,
                num_threads=2, provider="cpu", sample_rate=16000, feature_dim=80,
                decoding_method="modified_beam_search", max_active_paths=4,
            )
            if _has_hotwords():
                kwargs["hotwords_file"] = HOTWORDS_FILE
            _recognizer = sherpa_onnx.OnlineRecognizer.from_transducer(**kwargs)
        return _recognizer


class StreamSession:
    """一次持续的识别会话：喂音频 → 实时出字 → 断句输出完整文本"""

    def __init__(self):
        self.rec = get_recognizer()
        self.stream = self.rec.create_stream()
        self.committed = ""       # 已确认（断句）的文本
        self.last_text = ""       # 上一次 get_text 结果，用于检测变化

    def accept(self, samples_float32, sample_rate=16000):
        """喂入一段 float32 音频（单声道）。返回当前可见文本（含未确认部分）"""
        import numpy as np
        if sample_rate != 16000:
            n = int(len(samples_float32) * 16000 / sample_rate)
            idx = np.linspace(0, len(samples_float32) - 1, n).astype(int)
            samples_float32 = np.asarray(samples_float32)[idx]
        self.stream.accept_waveform(16000, np.asarray(samples_float32, dtype=np.float32))
        while self.rec.is_ready(self.stream):
            self.rec.decode_stream(self.stream)
        res = self.rec.get_result(self.stream)
        cur = res.text if hasattr(res, "text") else str(res)
        self.last_text = cur
        return self.committed + cur

    def is_endpoint(self):
        """检测到静音断句"""
        return self.rec.is_endpoint(self.stream)

    def commit(self):
        """确认当前句子，返回完整文本，并重置会话继续听"""
        res = self.rec.get_result(self.stream)
        cur = res.text if hasattr(res, "text") else str(res)
        full = (self.committed + cur).strip()
        # 重置：保留识别器但清空流
        self.stream = self.rec.create_stream()
        self.committed = ""
        self.last_text = ""
        return normalize_case(full)

    def reset(self):
        self.stream = self.rec.create_stream()
        self.committed = ""
        self.last_text = ""

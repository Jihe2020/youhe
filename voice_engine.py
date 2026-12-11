"""
LocalChat 语音引擎
- faster-whisper 语音识别（转录 / 实时）
- Ollama 专用翻译模型（默认 hy-mt）
- 显存协调：识别走 CPU，翻译走 Ollama GPU
"""
import io
import os
import tempfile
import threading
import time

# 让 huggingface_hub 走国内镜像（避免联网检查失败）
os.environ.setdefault("HF_ENDPOINT", "https://hf-mirror.com")

OLLAMA = "http://127.0.0.1:11434"
# 用户选择的专用翻译模型；若未安装则回退到 qwen3:8b
TRANSLATE_MODEL = os.environ.get("LOCALCHAT_TRANS_MODEL", "hy-mt1.5:1.8b")
FALLBACK_MODEL = "qwen3:8b"
TRANSLATE_SYSTEM = (
    "你是专业翻译引擎。把用户给的文本完整翻译成目标语言，只输出译文，"
    "不要解释、不要加引号、不要加原文、不要加任何前缀。保留原文的语气和口语感。"
)


def _is_hy_model(model):
    return "hy-mt" in model.lower() or "hy_mt" in model.lower()


_converter = None


def _to_simplified(text):
    """繁体转简体（懒加载，避免启动时开销）"""
    global _converter
    if not text:
        return text
    try:
        if _converter is None:
            import opencc
            _converter = opencc.OpenCC("t2s")
        return _converter.convert(text)
    except Exception:
        return text

# Whisper 只加载一次，懒加载，默认 small / int8 CPU
_engine = None
_engine_lock = threading.Lock()
_engine_name = None


def _local_whisper_path(model_size):
    """返回 faster-whisper 本地 snapshot 路径；找不到返回 None 让库自己下载"""
    import glob
    base = os.path.expanduser("~/.cache/huggingface/hub")
    pattern = os.path.join(base, "models--Systran--faster-whisper-" + model_size, "snapshots", "*")
    snaps = sorted(glob.glob(pattern), key=os.path.getmtime, reverse=True)
    for d in snaps:
        if os.path.exists(os.path.join(d, "model.bin")) and os.path.exists(os.path.join(d, "config.json")):
            return d
    return None


def get_engine(model_size="small"):
    """懒加载 faster-whisper，优先用本地缓存，避免联网"""
    global _engine, _engine_name
    with _engine_lock:
        if _engine is None or _engine_name != model_size:
            from faster_whisper import WhisperModel
            path = _local_whisper_path(model_size) or model_size
            # CPU + int8：不与 Ollama 抢显存，8GB 机器上最稳
            _engine = WhisperModel(path, device="cpu", compute_type="int8")
            _engine_name = model_size
        return _engine


def decode_audio_array(path, target_sr=16000):
    """把音频/视频解码成 16k 单声道 float32 数组，绕过 faster-whisper 与新版 PyAV 的兼容问题"""
    import numpy as np
    # 先试 soundfile（wav/flac/ogg 等）
    try:
        import soundfile as sf
        data, sr = sf.read(path, dtype="float32", always_2d=True)
        mono = data.mean(axis=1)
        if sr != target_sr:
            import math
            n = int(len(mono) * target_sr / sr)
            idx = np.linspace(0, len(mono) - 1, n).astype(int)
            mono = mono[idx]
        return mono
    except Exception:
        pass
    # 后备：PyAV 解码（mp3/mp4/m4a/webm 等）
    import av
    with av.open(path, mode="r") as container:
        stream = container.streams.audio[0]
        resampler = av.audio.resampler.AudioResampler(
            format="s16", layout="mono", rate=target_sr
        )
        chunks = []
        for frame in container.decode(audio=0):
            for out_frame in resampler.resample(frame):
                arr = out_frame.to_ndarray().reshape(-1)
                chunks.append(arr.astype(np.float32) / 32768.0)
        rest = resampler.resample(None)
        if rest:
            for out_frame in rest:
                chunks.append(out_frame.to_ndarray().reshape(-1).astype(np.float32) / 32768.0)
        if not chunks:
            raise RuntimeError("音频解码为空")
        return np.concatenate(chunks)


class TranscribeCancelled(Exception):
    """转录被用户取消"""
    pass


def transcribe_file(path, language=None, model_size="small", cancel_event=None, progress=None):
    """转录本地音频/视频文件，返回 {text, segments, language}
    cancel_event: threading.Event，被 set 时在推理中途抛出 TranscribeCancelled
    progress: 可选回调 func(done, total)，decode 完成后调用一次
    """
    engine = get_engine(model_size)
    if cancel_event is not None and cancel_event.is_set():
        raise TranscribeCancelled()
    audio = decode_audio_array(path)
    if cancel_event is not None and cancel_event.is_set():
        raise TranscribeCancelled()
    if progress:
        progress(True)
    kwargs = dict(beam_size=5, vad_filter=True, vad_parameters=dict(min_silence_duration_ms=500))
    if language and language != "auto":
        kwargs["language"] = language
    # 引导 Whisper 用简体中文输出（避免繁简混杂）
    if language in ("zh", "auto", None, ""):
        kwargs["initial_prompt"] = "下面是一段普通话对话，请用简体中文记录。"
    segments, info = engine.transcribe(audio, **kwargs)
    out = []
    for s in segments:
        if cancel_event is not None and cancel_event.is_set():
            raise TranscribeCancelled()
        text = s.text.strip()
        if info.language in ("zh", "cn"):
            text = _to_simplified(text)
        out.append({"start": round(s.start, 2), "end": round(s.end, 2), "text": text})
    return {"text": "".join(x["text"] for x in out), "segments": out, "language": info.language}


def transcribe_file_sherpa(path, language=None, cancel_event=None):
    """用 sherpa-onnx 流式模型转录文件（快，按静音/端点分段）"""
    import numpy as np
    import stream_asr
    from stream_asr import normalize_case
    audio = decode_audio_array(path)  # 16k float32
    session = stream_asr.StreamSession()
    out = []
    pos = 0
    seg_start = 0.0
    silence = 0.0
    chunk = 16000 * 2  # 每 2 秒喂一块
    for i in range(0, len(audio), chunk):
        if cancel_event is not None and cancel_event.is_set():
            raise TranscribeCancelled()
        piece = audio[i:i + chunk]
        session.accept(piece, 16000)
        pos += len(piece)
        rms = float(np.sqrt(np.mean(piece ** 2))) if piece.size else 0.0
        silence = 0.0 if rms >= 0.008 else silence + len(piece) / 16000
        if session.is_endpoint() or silence >= 0.5:
            full = normalize_case(session.commit()).strip()
            if full:
                out.append({"start": round(seg_start, 2), "end": round(pos / 16000, 2), "text": full})
            seg_start = pos / 16000
            silence = 0.0
    full = normalize_case(session.commit()).strip()
    if full:
        out.append({"start": round(seg_start, 2), "end": round(len(audio) / 16000, 2), "text": full})
    return {
        "text": "".join(x["text"] for x in out),
        "segments": out,
        "language": language or "auto",
    }


def available_models():
    """返回 Ollama 已安装模型名列表"""
    import urllib.request
    import json
    try:
        with urllib.request.urlopen(OLLAMA + "/api/tags", timeout=3) as r:
            d = json.loads(r.read().decode("utf-8"))
            return [m["name"] for m in d.get("models", [])]
    except Exception:
        return []


def pick_translate_model():
    models = available_models()
    if TRANSLATE_MODEL in models:
        return TRANSLATE_MODEL
    # 名称可能带 :latest 或不带，做宽松匹配
    for m in models:
        if m.startswith(TRANSLATE_MODEL.split(":")[0]):
            return m
    return FALLBACK_MODEL if FALLBACK_MODEL in models else (models[0] if models else TRANSLATE_MODEL)


def translate_text(text, target="中文", source="auto", model=None):
    """调用 Ollama 翻译文本。专用 hy-mt 用官方翻译 prompt，通用模型用 system 约束"""
    import urllib.request
    import json
    model = model or pick_translate_model()
    if _is_hy_model(model):
        # 官方 prompt：中文相关用中文模板，其余用英文模板
        if target in ("中文", "简体中文", "Chinese"):
            user_prompt = "将以下文本翻译为%s，注意只需要输出翻译后的结果，不要额外解释：\n\n%s" % (target, text)
        else:
            user_prompt = "Translate the following segment into %s, without additional explanation.\n\n%s" % (target, text)
        messages = [{"role": "user", "content": user_prompt}]
        options = {"temperature": 0.7, "top_k": 20, "top_p": 0.6, "repeat_penalty": 1.05, "num_predict": 512}
    else:
        src = "" if source in ("auto", None, "") else "，源语言是" + source
        messages = [
            {"role": "system", "content": TRANSLATE_SYSTEM},
            {"role": "user", "content": "把下面文本翻译成%s%s：\n\n%s" % (target, src, text)},
        ]
        options = {"temperature": 0.3, "num_predict": 512}
    payload = {"model": model, "stream": False, "options": options, "messages": messages}
    req = urllib.request.Request(
        OLLAMA + "/api/chat",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=60) as r:
        d = json.loads(r.read().decode("utf-8"))
    return d.get("message", {}).get("content", "").strip()


def unload_ollama_model(model):
    """把某个模型从显存卸载（keep_alive=0），给别的模型腾地方"""
    import urllib.request
    import json
    payload = {"model": model, "keep_alive": 0}
    req = urllib.request.Request(
        OLLAMA + "/api/generate",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            r.read()
        return True
    except Exception:
        return False

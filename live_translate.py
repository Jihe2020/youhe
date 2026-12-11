"""
LocalChat 实时字幕（低延迟流式版）
抓系统声音 → 滚动窗口识别 → （可选）异步翻译 → 可交互悬浮字幕窗
"""
import argparse
import ctypes
import json
import os
import queue
import sys
import threading
import time
import tkinter as tk
import tkinter.font as tkfont

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import voice_engine

SAMPLE_RATE = 48000
CHUNK = 1024
# 滚动识别窗口：每累积 WINDOW_SEC 秒识别一次，窗口之间重叠 OVERLAP_SEC 秒避免切词
WINDOW_SEC = 2.5
OVERLAP_SEC = 0.5
MIN_AUDIO_SEC = 0.6

CONF_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".subtitle_conf.json")


def load_conf():
    defaults = {"x": None, "y": None, "w": 1150, "h": 130, "font": 26, "opacity": 0.88, "w2": True}
    try:
        if os.path.exists(CONF_FILE):
            saved = json.load(open(CONF_FILE, encoding="utf-8"))
            defaults.update(saved)
            # 一次性迁移：把旧版每行偏短的宽度放大到新默认值
            if not saved.get("w2"):
                defaults["w"] = max(defaults["w"], 1150)
                defaults["w2"] = True
    except Exception:
        pass
    # 限制到允许的窗口范围，避免旧配置或异常值导致溢出
    defaults["w"] = max(450, min(1600, defaults["w"]))
    defaults["h"] = max(80, min(400, defaults["h"]))
    return defaults


def save_conf(conf):
    try:
        json.dump(conf, open(CONF_FILE, "w", encoding="utf-8"))
    except Exception:
        pass


def find_speaker():
    """找到可抓系统声音的 loopback 设备"""
    try:
        import soundcard as sc
        try:
            mics = sc.all_microphones(include_loopback=True)
            loops = [m for m in mics if getattr(m, "isloopback", False)]
            if loops:
                try:
                    default_name = sc.default_speaker().name
                    for m in loops:
                        if m.name == default_name:
                            return m, None
                except Exception:
                    pass
                return loops[0], None
        except TypeError:
            pass
        spk = sc.default_speaker() if hasattr(sc, "default_speaker") else None
        if spk and hasattr(spk, "recorder"):
            return spk, None
        return None, "没有可用的 loopback 录音设备"
    except Exception as e:
        return None, str(e)


def set_click_through(hwnd, enabled):
    """Windows：切换窗口鼠标穿透"""
    try:
        GWL_EXSTYLE = -20
        WS_EX_TRANSPARENT = 0x00000020
        style = ctypes.windll.user32.GetWindowLongW(hwnd, GWL_EXSTYLE)
        if enabled:
            style |= WS_EX_TRANSPARENT
        else:
            style &= ~WS_EX_TRANSPARENT
        ctypes.windll.user32.SetWindowLongW(hwnd, GWL_EXSTYLE, style)
    except Exception:
        pass


def make_overlay(q, stop_flag, conf, stop_file="", no_translate=False):
    """悬浮字幕窗：顶部控制条可交互（拖动/缩放/字体），字幕区默认鼠标穿透"""
    root = tk.Tk()
    root.title("LocalChat 字幕")
    root.overrideredirect(True)
    root.attributes("-topmost", True)
    root.attributes("-alpha", conf["opacity"])

    sw, sh = root.winfo_screenwidth(), root.winfo_screenheight()
    x = conf["x"] if conf["x"] is not None else (sw - conf["w"]) // 2
    y = conf["y"] if conf["y"] is not None else sh - conf["h"] - 80
    x = max(0, min(x, sw - 100)); y = max(0, min(y, sh - 60))
    root.geometry("%dx%d+%d+%d" % (conf["w"], conf["h"], x, y))

    # 字号随窗口宽度等比缩放：基准 1150px 宽对应 26 号字
    # 这样窗口和字号同比变化，每行固定字宽占窗口的比例恒定，无需手动调字体
    BASE_W, BASE_FONT = 1150, 26
    def font_for_width(w):
        return max(12, min(64, round(BASE_FONT * w / BASE_W)))
    font_size = font_for_width(conf["w"])

    outer = tk.Frame(root, bg="#0d0d0d")
    outer.pack(fill="both", expand=True)

    # 顶部控制条（不穿透，可拖动）
    bar = tk.Frame(outer, bg="#1a1a1a", height=22)
    bar.pack(fill="x", side="top")
    bar.pack_propagate(False)
    title = tk.Label(bar, text="字幕" + (" · 仅识别" if no_translate else ""),
                     fg="#888", bg="#1a1a1a", font=("Microsoft YaHei UI", 10))
    title.pack(side="left", padx=8)

    tk.Button(bar, text="✕", command=lambda: (stop_flag.set(), root.destroy()),
              bg="#1a1a1a", fg="#d66", bd=0, font=("Microsoft YaHei UI", 10), width=3).pack(side="right")

    # 字幕区：翻译模式=上方原文(小字)+下方译文；仅识别模式=单个大字幕区
    text_frame = tk.Frame(outer, bg="#0d0d0d")
    text_frame.pack(fill="both", expand=True)
    orig_font_size = font_size if no_translate else max(11, int(font_size * 0.68))
    avail_w = max(100, conf["w"] - 40)

    orig_label = tk.Label(text_frame, text="", fg="#9aa0a6", bg="#0d0d0d",
                          font=("Microsoft YaHei UI", orig_font_size),
                          wraplength=avail_w, justify="center", anchor="s")
    if not no_translate:
        orig_label.pack(fill="both", expand=True, padx=16, pady=(6, 0))
    trans_label = tk.Label(text_frame, text="正在加载识别模型…", fg="#c9a227", bg="#0d0d0d",
                           font=("Microsoft YaHei UI", font_size),
                           wraplength=avail_w, justify="center", anchor="n")
    trans_label.pack(fill="both", expand=True, padx=16, pady=(0, 6))

    # 每个区域最多 2 行；用 Tk wraplength 原生折行兜底（绝不溢出）
    MAX_LINES = 2
    measure_fonts = {
        "orig": tkfont.Font(font=("Microsoft YaHei UI", orig_font_size)),
        "trans": tkfont.Font(font=("Microsoft YaHei UI", font_size)),
    }
    _width_cache = {"orig": {}, "trans": {}}

    def char_w(ch, zone):
        cache = _width_cache[zone]
        w = cache.get(ch)
        if w is None:
            try:
                w = measure_fonts[zone].measure(ch)
            except Exception:
                w = 12
            cache[ch] = w
        return w

    def fit_text(text, color, zone="trans"):
        """保留尾部内容写入对应 label；折行交给 Tk wraplength。仅识别时全部写入 trans_label"""
        if no_translate:
            zone = "trans"  # 纯识别：所有文字走唯一的大字幕区
        target = orig_label if zone == "orig" else trans_label
        max_lines = 3 if no_translate else MAX_LINES
        if not text:
            target.config(text="", fg=color)
            return 0
        avail = max(100, int(target.cget("wraplength")) or avail_w)
        total_w = sum(char_w(ch, zone) for ch in text if ch != "\n")
        est_lines = max(1, int(total_w / avail) + 1)
        if est_lines > max_lines:
            budget = avail * max_lines
            acc, cut = 0.0, 0
            for i in range(len(text) - 1, -1, -1):
                if text[i] == "\n":
                    continue
                acc += char_w(text[i], zone)
                if acc > budget:
                    cut = i + 1
                    break
            shown = "… " + text[cut:].lstrip()
            shown_lines = max_lines
        else:
            shown = text
            shown_lines = est_lines
        target.config(text=shown, fg=color)
        return shown_lines

    def adjust_height():
        """窗口高度不足时增高：纯识别按单区3行，翻译按原文2行+译文2行"""
        if no_translate:
            need_h = int(22 + 16 + font_size * 1.35 * 3) + 10
        else:
            need_h = int(22 + 16 + (orig_font_size * 1.15 + font_size * 1.35) * 2) + 10
        if need_h > root.winfo_height() and need_h <= 400:
            root.geometry("%dx%d" % (root.winfo_width(), need_h))

    # 右下角缩放手柄
    handle = tk.Frame(outer, bg="#555", width=16, height=16, cursor="sizing")
    handle.place(relx=1.0, rely=1.0, anchor="se")

    try:
        hwnd = ctypes.windll.user32.GetParent(root.winfo_id())
        GWL_EXSTYLE = -20
        WS_EX_LAYERED = 0x00080000
        WS_EX_TOOLWINDOW = 0x00000080
        style = ctypes.windll.user32.GetWindowLongW(hwnd, GWL_EXSTYLE)
        ctypes.windll.user32.SetWindowLongW(hwnd, GWL_EXSTYLE, style | WS_EX_LAYERED | WS_EX_TOOLWINDOW)
    except Exception:
        hwnd = None

    # 拖动：控制条
    drag = {"on": False, "sx": 0, "sy": 0, "ox": 0, "oy": 0}
    def drag_start(e):
        drag["on"] = True; drag["sx"] = e.x_root; drag["sy"] = e.y_root
        drag["ox"] = root.winfo_x(); drag["oy"] = root.winfo_y()
    def drag_move(e):
        if not drag["on"]: return
        root.geometry("+%d+%d" % (drag["ox"] + e.x_root - drag["sx"], drag["oy"] + e.y_root - drag["sy"]))
    def drag_end(e):
        if not drag["on"]: return
        drag["on"] = False
        conf["x"] = root.winfo_x(); conf["y"] = root.winfo_y(); save_conf(conf)
    for w in [bar, title]:
        w.bind("<ButtonPress-1>", drag_start)
        w.bind("<B1-Motion>", drag_move)
        w.bind("<ButtonRelease-1>", drag_end)

    # 缩放：右下角
    resize = {"on": False, "sx": 0, "sy": 0, "ow": 0, "oh": 0}
    def rs_start(e):
        resize["on"] = True; resize["sx"] = e.x_root; resize["sy"] = e.y_root
        resize["ow"] = root.winfo_width(); resize["oh"] = root.winfo_height()
    def rs_move(e):
        nonlocal font_size, orig_font_size
        if not resize["on"]: return
        # 限制窗口范围，避免极端尺寸导致溢出或看不清
        nw = max(450, min(1600, resize["ow"] + e.x_root - resize["sx"]))
        nh = max(80, min(400, resize["oh"] + e.y_root - resize["sy"]))
        root.geometry("%dx%d" % (nw, nh))
        # 字号随宽度等比变化；两个 label 的字体/宽度同步，缓存失效
        font_size = font_for_width(nw)
        orig_font_size = font_size if no_translate else max(11, int(font_size * 0.68))
        wlen = max(100, nw - 40)
        orig_label.config(font=("Microsoft YaHei UI", orig_font_size), wraplength=wlen)
        trans_label.config(font=("Microsoft YaHei UI", font_size), wraplength=wlen)
        measure_fonts["orig"].configure(size=orig_font_size)
        measure_fonts["trans"].configure(size=font_size)
        _width_cache["orig"].clear(); _width_cache["trans"].clear()
    def rs_end(e):
        if not resize["on"]: return
        resize["on"] = False
        conf["w"] = root.winfo_width(); conf["h"] = root.winfo_height()
        conf["font"] = font_size
        save_conf(conf)
    handle.bind("<ButtonPress-1>", rs_start)
    handle.bind("<B1-Motion>", rs_move)
    handle.bind("<ButtonRelease-1>", rs_end)

    # 鼠标进控制条/手柄区域取消穿透，离开恢复
    def enter(e):
        if hwnd: set_click_through(hwnd, False)
    def leave(e):
        if hwnd and not drag["on"] and not resize["on"]:
            set_click_through(hwnd, True)
            conf["x"] = root.winfo_x(); conf["y"] = root.winfo_y(); save_conf(conf)
    for w in [bar, title, handle]:
        w.bind("<Enter>", enter); w.bind("<Leave>", leave)
    if hwnd: set_click_through(hwnd, True)

    def poll():
        if stop_file and os.path.exists(stop_file):
            stop_flag.set(); root.destroy(); return
        latest_partial = None
        try:
            # 每轮最多处理 50 条，防止积压时卡死主线程
            for _ in range(50):
                try:
                    item = q.get_nowait()
                except queue.Empty:
                    break
                if item is None:
                    root.destroy(); return
                if not isinstance(item, tuple):
                    continue
                kind = item[0]
                if kind == "partial":
                    latest_partial = item[1]  # 只记最新，循环末尾统一处理一次
                elif kind == "raw":
                    # 识别原文 → 上方原文区（小字灰）
                    try:
                        fit_text(item[1], "#c8ccd2", "orig")
                    except Exception:
                        pass
                elif kind in ("text", "ready", "status"):
                    # 翻译/提示 → 下方译文区
                    color = {"text": "#ffffff", "ready": "#5ecb8a", "status": "#c9a227"}[kind]
                    try:
                        fit_text(item[1], color, "trans")
                    except Exception:
                        pass
            # 队列里剩余的 partial 全部丢弃，只显示最后一个（原文区）
            if latest_partial is not None:
                try:
                    fit_text(latest_partial, "#9aa0a6", "orig")
                except Exception:
                    pass
            try:
                adjust_height()
            except Exception:
                pass
        except Exception:
            pass  # 防止任何异常中断 poll 链导致窗口卡死
        if stop_flag.is_set():
            root.destroy(); return
        root.after(60, poll)

    root.after(60, poll)
    root.mainloop()


def audio_loop(speaker, q, stop_flag, args):
    """真流式识别：边听边出字，静音断句后异步翻译"""
    import stream_asr
    from stream_asr import normalize_case
    try:
        session = stream_asr.StreamSession()
    except Exception as e:
        q.put(("status", "识别模型加载失败：%s" % str(e)[:100]))
        return
    mode = "仅识别" if args.no_translate else "识别+翻译"
    q.put(("ready", "✓ 已就绪 · %s · 开始播放吧" % mode))

    seq = 0
    last_partial = [None]  # 用列表便于闭包内修改

    def send_partial(text):
        """只在文字真正变化时发送，避免消息洪水"""
        if text != last_partial[0]:
            last_partial[0] = text
            # 队列堆积过多时丢弃旧消息，只留最新的，防止内存/主线程被拖垮
            if q.qsize() > 20:
                try:
                    q.get_nowait()
                except queue.Empty:
                    pass
            q.put(("partial", text))

    active_translate = [0]  # 活跃翻译线程数

    def do_translate(text, my_seq):
        try:
            out = voice_engine.translate_text(text, target=args.target, source=args.source)
            if out and my_seq == seq:
                q.put(("text", out))
        except Exception as e:
            q.put(("status", "翻译出错：%s" % str(e)[:60]))
        finally:
            active_translate[0] -= 1

    def on_sentence(full):
        """断句得到完整文本"""
        nonlocal seq
        full = full.strip()
        if not full:
            return
        seq += 1
        my_seq = seq
        if args.no_translate:
            q.put(("text", full))
        else:
            q.put(("raw", full))  # 原文灰色
            # 最多 2 个活跃翻译线程，防止 Ollama 卡顿时线程堆积
            if active_translate[0] < 2:
                active_translate[0] += 1
                threading.Thread(target=do_translate, args=(full, my_seq), daemon=True).start()

    # 静音断句参数（不依赖 sherpa 的端点检测，它在此模型上从不触发）
    SILENCE_MS = 600       # 静音超过此时长就断句并翻译
    MAX_SPEECH_MS = 10000  # 连续说话超过此时长强制断句
    RMS_ON = 0.008         # 判定为"有声"的能量阈值
    silence_ms = 0.0
    speech_ms = 0.0
    chunk_ms = CHUNK / SAMPLE_RATE * 1000

    def break_sentence():
        """断句：输出完整识别文本并触发翻译"""
        nonlocal silence_ms, speech_ms
        full = session.commit()
        if full.strip():
            on_sentence(full)  # 内部发 raw 显示完整原文到原文区
        else:
            send_partial("")   # 无内容时清空原文区
        silence_ms = 0.0
        speech_ms = 0.0

    try:
        with speaker.recorder(samplerate=SAMPLE_RATE, channels=1, blocksize=CHUNK) as rec:
            while not stop_flag.is_set():
                data = rec.record(numframes=CHUNK)
                mono = np.asarray(data, dtype=np.float32).reshape(-1)
                # 喂给流式识别器，拿到当前可见文本
                cur = session.accept(mono, SAMPLE_RATE)
                send_partial(normalize_case(cur.strip()))

                # RMS 能量判断是否在说话
                rms = float(np.sqrt(np.mean(mono ** 2))) if mono.size else 0.0
                if rms >= RMS_ON:
                    silence_ms = 0.0
                    speech_ms += chunk_ms
                else:
                    silence_ms += chunk_ms

                # 断句条件：静音够久 或 说得太久 或 sherpa 端点（辅助）
                if (silence_ms >= SILENCE_MS and speech_ms > 300) or speech_ms >= MAX_SPEECH_MS or session.is_endpoint():
                    break_sentence()
    except Exception as e:
        q.put(("status", "录音失败：%s（检查音频设备）" % str(e)[:100]))
    finally:
        if stop_flag.is_set():
            q.put(None)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", default="ja", help="源语言：ja / en / auto")
    ap.add_argument("--target", default="中文", help="目标语言")
    ap.add_argument("--model", default="base", help="Whisper 模型大小（默认 base 兼顾速度与准确率）")
    ap.add_argument("--no-translate", action="store_true", help="仅识别字幕，不翻译")
    ap.add_argument("--stop-file", default="")
    args = ap.parse_args()

    speaker, err = find_speaker()
    if err:
        print("音频设备不可用：%s" % err, flush=True)
        q = queue.Queue(); q.put(("status", "音频设备不可用：" + err))
        make_overlay(q, threading.Event(), load_conf(), args.stop_file, args.no_translate)
        return

    q = queue.Queue()
    stop_flag = threading.Event()

    def watch_stop():
        while not stop_flag.is_set():
            if args.stop_file and os.path.exists(args.stop_file):
                stop_flag.set(); q.put(None); return
            time.sleep(0.2)

    threading.Thread(target=watch_stop, daemon=True).start()
    threading.Thread(target=audio_loop, args=(speaker, q, stop_flag, args), daemon=True).start()
    make_overlay(q, stop_flag, load_conf(), args.stop_file, args.no_translate)


if __name__ == "__main__":
    main()

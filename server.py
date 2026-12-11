"""
LocalChat 本地服务
- 托管静态页面
- 代理本机 Ollama API，规避浏览器跨域限制
- 本地知识库 API
"""
import http.server
import socketserver
import urllib.request
import urllib.error
import urllib.parse
import json
import os
import base64
import tempfile
import traceback
import subprocess
import sys
import threading

import kb
import voice_engine
import qq_admin

# 转录任务取消标志：task_id -> threading.Event
TRANSCRIBE_TASKS = {}
TRANSCRIBE_LOCK = threading.Lock()

OLLAMA = "http://127.0.0.1:11434"
PORT = 8741
HERE = os.path.dirname(os.path.abspath(__file__))
LIVE_PROC = None  # 实时翻译子进程


def send_json(handler, obj, code=200):
    data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
    handler.send_response(code)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(data)))
    handler.end_headers()
    handler.wfile.write(data)


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=HERE, **kwargs)

    def do_GET(self):
        if self.path.startswith("/kb/docs"):
            try:
                qs = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                conv = qs.get("conv", [None])[0]
                send_json(self, {"docs": kb.load_index(conv)["docs"]})
            except Exception as e:
                send_json(self, {"error": str(e)}, 500)
        elif self.path.startswith("/qq/"):
            self.qq_get(self.path)
        elif self.path.startswith("/api/"):
            self.proxy(self.path, None)
        else:
            super().do_GET()

    def do_POST(self):
        if self.path.startswith("/kb/"):
            length = int(self.headers.get("Content-Length", 0))
            body = self.rfile.read(length) if length else b"{}"
            self.kb_route(self.path, body)
        elif self.path.startswith("/voice/"):
            length = int(self.headers.get("Content-Length", 0))
            body = self.rfile.read(length) if length else b"{}"
            self.voice_route(self.path, body)
        elif self.path.startswith("/qq/"):
            length = int(self.headers.get("Content-Length", 0))
            body = self.rfile.read(length) if length else b"{}"
            self.qq_route(self.path, body)
        elif self.path.startswith("/api/"):
            length = int(self.headers.get("Content-Length", 0))
            body = self.rfile.read(length) if length else None
            self.proxy(self.path, body)
        else:
            self.send_error(404)

    def qq_get(self, path):
        """QQ 管理 GET：状态 / 日志 / 记忆"""
        try:
            if path.startswith("/qq/status"):
                send_json(self, qq_admin.status())
            elif path.startswith("/qq/logs"):
                import urllib.parse as up
                qs = up.parse_qs(up.urlparse(path).query)
                n = int(qs.get("n", [100])[0])
                send_json(self, qq_admin.get_logs(n))
            elif path.startswith("/qq/memory"):
                send_json(self, qq_admin.get_memory())
            elif path.startswith("/qq/longmem"):
                send_json(self, qq_admin.get_longmem())
            elif path.startswith("/qq/stickers"):
                send_json(self, qq_admin.get_stickers())
            elif path.startswith("/qq/config"):
                send_json(self, qq_admin.load_conf())
            else:
                send_json(self, {"error": "unknown qq route"}, 404)
        except Exception as e:
            traceback.print_exc()
            send_json(self, {"error": str(e)}, 500)

    def qq_route(self, path, body):
        """QQ 管理 POST：配置 / 启停 / 登录 / 清记忆"""
        try:
            data = json.loads(body.decode("utf-8")) if body else {}
            if path.startswith("/qq/config"):
                send_json(self, {"ok": True, "config": qq_admin.save_conf(data)})
            elif path.startswith("/qq/bridge/start"):
                send_json(self, qq_admin.start_bridge())
            elif path.startswith("/qq/bridge/stop"):
                send_json(self, qq_admin.stop_bridge())
            elif path.startswith("/qq/bridge/restart"):
                send_json(self, qq_admin.restart_bridge())
            elif path.startswith("/qq/napcat/start"):
                send_json(self, qq_admin.start_napcat())
            elif path.startswith("/qq/napcat/stop"):
                send_json(self, qq_admin.stop_napcat())
            elif path.startswith("/qq/stop-all"):
                send_json(self, qq_admin.stop_all())
            elif path.startswith("/qq/memory/clear"):
                send_json(self, qq_admin.clear_memory(data.get("session")))
            elif path.startswith("/qq/longmem/add"):
                send_json(self, qq_admin.add_longmem(data.get("session", "private_default"), data.get("text", "")))
            elif path.startswith("/qq/longmem/remove"):
                send_json(self, qq_admin.remove_longmem(data.get("session"), data.get("idx")))
            elif path.startswith("/qq/longmem/clear"):
                send_json(self, qq_admin.clear_longmem(data.get("session")))
            elif path.startswith("/qq/stickers/open"):
                send_json(self, qq_admin.open_sticker_folder())
            elif path.startswith("/qq/sticker/tags"):
                send_json(self, qq_admin.save_sticker_tags(data))
            elif path.startswith("/qq/sticker/delete"):
                send_json(self, qq_admin.delete_sticker(data.get("name", "")))
            elif path.startswith("/qq/sticker/upload"):
                send_json(self, qq_admin.upload_sticker(data.get("name", ""), data.get("data", "")))
            else:
                send_json(self, {"error": "unknown qq route"}, 404)
        except Exception as e:
            traceback.print_exc()
            send_json(self, {"error": str(e)}, 500)

    def voice_route(self, path, body):
        """语音相关 API：转录 / 翻译 / 实时字幕开关"""
        global LIVE_PROC
        try:
            data = json.loads(body.decode("utf-8"))
            if path.startswith("/voice/transcribe/cancel"):
                task_id = data.get("taskId") or ""
                with TRANSCRIBE_LOCK:
                    evt = TRANSCRIBE_TASKS.get(task_id)
                if evt:
                    evt.set()
                send_json(self, {"ok": True, "cancelled": bool(evt)})
            elif path.startswith("/voice/transcribe/clear"):
                # 清理临时目录里遗留的转录缓存文件
                count = 0
                tmpdir = tempfile.gettempdir()
                for fn in os.listdir(tmpdir):
                    if fn.startswith("tmp") and os.path.splitext(fn)[1].lower() in (
                        ".wav", ".mp3", ".m4a", ".webm", ".mp4", ".ogg", ".flac"
                    ):
                        try:
                            os.remove(os.path.join(tmpdir, fn)); count += 1
                        except Exception:
                            pass
                send_json(self, {"ok": True, "removed": count})
            elif path.startswith("/voice/transcribe"):
                task_id = data.get("taskId") or ""
                cancel_evt = threading.Event()
                with TRANSCRIBE_LOCK:
                    TRANSCRIBE_TASKS[task_id] = cancel_evt
                raw = base64.b64decode(data["data"])
                suffix = os.path.splitext(data.get("name", "audio.wav"))[1] or ".wav"
                with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as f:
                    f.write(raw)
                    tmp = f.name
                try:
                    engine_name = data.get("engine", "whisper")
                    if engine_name == "sherpa":
                        result = voice_engine.transcribe_file_sherpa(
                            tmp, data.get("language"), cancel_event=cancel_evt,
                        )
                    else:
                        result = voice_engine.transcribe_file(
                            tmp, data.get("language"), data.get("model", "small"),
                            cancel_event=cancel_evt,
                        )
                    send_json(self, {"ok": True, **result})
                except voice_engine.TranscribeCancelled:
                    send_json(self, {"ok": False, "cancelled": True})
                finally:
                    try: os.remove(tmp)
                    except Exception: pass
                    with TRANSCRIBE_LOCK:
                        TRANSCRIBE_TASKS.pop(task_id, None)
            elif path.startswith("/voice/translate"):
                text = data.get("text", "")
                if not text.strip():
                    send_json(self, {"ok": True, "text": ""})
                else:
                    out = voice_engine.translate_text(
                        text, data.get("target", "中文"), data.get("source", "auto"),
                        data.get("model")
                    )
                    send_json(self, {"ok": True, "text": out})
            elif path.startswith("/voice/models"):
                send_json(self, {
                    "ok": True,
                    "translate": voice_engine.pick_translate_model(),
                    "installed": voice_engine.available_models(),
                })
            elif path.startswith("/voice/live/start"):
                if LIVE_PROC is not None and LIVE_PROC.poll() is None:
                    send_json(self, {"ok": True, "running": True, "msg": "已在运行"})
                    return
                stop_file = os.path.join(HERE, ".live_stop")
                try: os.remove(stop_file)
                except Exception: pass
                flags = [
                    sys.executable, os.path.join(HERE, "live_translate.py"),
                    "--source", data.get("source", "ja"),
                    "--target", data.get("target", "中文"),
                    "--model", data.get("model", "base"),
                    "--stop-file", stop_file,
                ]
                if data.get("noTranslate"):
                    flags.append("--no-translate")
                creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
                LIVE_PROC = subprocess.Popen(
                    flags, cwd=HERE, creationflags=creationflags,
                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                )
                send_json(self, {"ok": True, "running": True, "pid": LIVE_PROC.pid})
            elif path.startswith("/voice/live/stop"):
                stop_file = os.path.join(HERE, ".live_stop")
                with open(stop_file, "w") as f:
                    f.write("stop")
                send_json(self, {"ok": True, "running": False})
            elif path.startswith("/voice/live/status"):
                running = LIVE_PROC is not None and LIVE_PROC.poll() is None
                send_json(self, {"ok": True, "running": running})
            else:
                send_json(self, {"error": "unknown voice route"}, 404)
        except Exception as e:
            traceback.print_exc()
            send_json(self, {"error": str(e)}, 500)

    def kb_route(self, path, body):
        try:
            data = json.loads(body.decode("utf-8"))
            conv = data.get("conv")
            if path == "/kb/upload":
                name = data["name"]
                raw = base64.b64decode(data["data"])
                safe = os.path.basename(name).replace("/", "_").replace("\\", "_")
                fd, tmp = tempfile.mkstemp(suffix=os.path.splitext(safe)[1])
                try:
                    with os.fdopen(fd, "wb") as f:
                        f.write(raw)
                    count = kb.add_file(tmp, safe, conv)
                    send_json(self, {"ok": True, "name": safe, "chunks": count})
                finally:
                    try: os.remove(tmp)
                    except Exception: pass
            elif path == "/kb/query":
                results = kb.query(data.get("q", ""), int(data.get("top_k", 4)), conv)
                send_json(self, {"results": results})
            elif path == "/kb/delete":
                kb.remove_doc(data["name"], conv)
                send_json(self, {"ok": True})
            elif path == "/kb/migrate":
                send_json(self, kb.migrate_legacy(conv))
            elif path == "/kb/drop":
                kb.drop_conv(conv)
                send_json(self, {"ok": True})
            else:
                send_json(self, {"error": "unknown"}, 404)
        except Exception as e:
            traceback.print_exc()
            send_json(self, {"error": str(e)}, 500)

    def proxy(self, path, body):
        url = OLLAMA + path
        try:
            req = urllib.request.Request(url, data=body, method="POST" if body else "GET")
            if body:
                req.add_header("Content-Type", "application/json")
            with urllib.request.urlopen(req, timeout=300) as resp:
                content_type = resp.headers.get("Content-Type", "application/json")
                self.send_response(200)
                self.send_header("Content-Type", content_type)
                self.send_header("Cache-Control", "no-cache")
                self.end_headers()
                while True:
                    chunk = resp.read(4096)
                    if not chunk:
                        break
                    self.wfile.write(chunk)
        except urllib.error.HTTPError as e:
            self.send_error(e.code, e.reason)
        except Exception as e:
            self.send_error(502, "Ollama unreachable: %s" % e)

    def log_message(self, fmt, *args):
        pass


def main():
    os.chdir(HERE)
    kb.ensure_dir()
    socketserver.ThreadingTCPServer.allow_reuse_address = True
    with socketserver.ThreadingTCPServer(("127.0.0.1", PORT), Handler) as httpd:
        print("LocalChat serving on http://127.0.0.1:%d" % PORT, flush=True)
        httpd.serve_forever()


if __name__ == "__main__":
    main()

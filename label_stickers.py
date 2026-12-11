"""
批量给表情包打标签（用 qwen3-vl:4b 识别图片内容）
- 断点续传：已有标签的跳过
- 每 20 张保存一次
- 2 并发加速
"""
import base64, json, os, sys, time, glob, urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

BASE = Path(__file__).resolve().parent
STICKER_DIR = BASE / "qq_stickers"
META = BASE / "qq_stickers.json"
OLLAMA = "http://127.0.0.1:11434"
MODEL = "qwen3-vl:4b"
PROMPT = "用3到5个简短的中文标签描述这张表情包的含义或情绪，比如：猫,无语,开心,摸鱼。只输出标签，用逗号分隔，不要解释。"

def load_meta():
    if META.exists():
        try:
            return json.loads(META.read_text(encoding="utf-8"))
        except Exception:
            pass
    return {}

def save_meta(meta):
    tmp = META.with_suffix(".tmp")
    tmp.write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, META)

def label_one(path):
    name = path.name
    try:
        b64 = base64.b64encode(path.read_bytes()).decode()
        payload = {"model": MODEL, "messages": [{"role": "user", "content": PROMPT, "images": [b64]}],
                   "stream": False, "think": False,
                   "options": {"num_predict": 40, "temperature": 0.2}}
        req = urllib.request.Request(OLLAMA + "/api/chat",
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"}, method="POST")
        with urllib.request.urlopen(req, timeout=120) as r:
            d = json.loads(r.read().decode("utf-8"))
        out = d.get("message", {}).get("content", "").strip()
        tags = [t.strip() for t in out.replace("，", ",").split(",") if t.strip() and len(t.strip()) <= 12]
        tags = tags[:5]
        return name, tags[:5], None
    except Exception as e:
        return name, [], str(e)[:80]

def main():
    meta = load_meta()
    files = [p for p in STICKER_DIR.iterdir()
             if p.suffix.lower() in (".png", ".jpg", ".jpeg", ".gif")]
    todo = [p for p in files if not meta.get(p.name, {}).get("tags")]
    print("总图 %d 张，待打标签 %d 张" % (len(files), len(todo)), flush=True)
    if not todo:
        print("全部已打标签，退出")
        return
    done = 0
    errors = 0
    t0 = time.time()
    with ThreadPoolExecutor(max_workers=2) as ex:
        futures = {ex.submit(label_one, p): p for p in todo}
        for fut in as_completed(futures):
            name, tags, err = fut.result()
            done += 1
            if err:
                errors += 1
                meta.setdefault(name, {})["tags"] = ["未识别"]
                print("[%d/%d] %s 失败: %s" % (done, len(todo), name[:12], err), flush=True)
            else:
                meta.setdefault(name, {})["tags"] = tags
                if done % 10 == 0:
                    print("[%d/%d] %s → %s (%.0fs)" % (done, len(todo), name[:12], ",".join(tags), time.time() - t0), flush=True)
            if done % 20 == 0:
                save_meta(meta)
    save_meta(meta)
    print("完成！共 %d 张，失败 %d 张，耗时 %.1f 分钟" % (done, errors, (time.time() - t0) / 60), flush=True)

if __name__ == "__main__":
    main()

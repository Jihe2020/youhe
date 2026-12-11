"""
QQ 机器人管理后端：状态查询 / 配置读写 / 进程启停 / 记忆管理 / 日志
供 server.py 的 /qq/* 路由调用
"""
import json
import os
import sys
import subprocess
import time
import urllib.request
from pathlib import Path

BASE = Path(__file__).resolve().parent
CONF_FILE = BASE / "qq_bridge_config.json"
MEM_FILE = BASE / "qq_bridge_memory.json"
LONGMEM_FILE = BASE / "qq_longmemory.json"
STICKER_DIR = BASE / "qq_stickers"
STICKER_META = BASE / "qq_stickers.json"
LOG_FILE = BASE / "qq_bridge.log"
BRIDGE_SCRIPT = BASE / "qq_bridge.py"
PY = os.environ.get("PYTHON_EXE", sys.executable)  # 默认用当前 Python
NAPCAT_DIR = Path(os.environ.get("NAPCAT_DIR", ""))  # 设环境变量或自行填写 NapCat 安装目录
NAPCAT_BAT = NAPCAT_DIR / "napcat.bat"

# 默认配置（与 qq_bridge.py 保持一致）
DEFAULTS = {
    "ws_url": "ws://127.0.0.1:3001", "token": "<填你的Token>",
    "text_model": "qwen3:8b", "vision_model": "qwen3-vl:4b",
    "master_qq": "", "allowed_groups": [],
    "reply_delay_min": 1.2, "reply_delay_max": 4.0, "chars_per_sec": 12,
    "private_silence": 0.05, "group_silence": 0.55, "group_at_only": True,
    "bot_names": ["bot", "机器人", "助手"], "sticker_chance": 0.06,
    "max_history": 12, "mem_ttl_days": 30,
    "temperature": 0.9, "top_p": 0.9, "repeat_penalty": 1.3,
    "split_enabled": True, "split_max": 3, "split_gap_min": 0.5, "split_gap_max": 1.5,
    "system_prompt": """你是一个真人朋友，在QQ上聊天。请严格遵守：
1. 说话口语化、简短自然，像真人打字，不要书面语、不要书面总结、不要分点列表。
2. 对方发短句（如"哦""哈哈""？"）你就短回，甚至只回几个字，不要长篇大论。
3. 不要用"作为AI"之类的表述，你就是一个人。
4. 可以跑题、可以接话茬、可以开玩笑，偶尔用语气词（啊、呢、吧、哈哈）。
5. 不要每段都很完整，真人聊天经常是碎片化的。
6. 回复里不要提"记忆""会话""模型"这些技术词。""",
    "group_system_prompt": """【最高优先级·标点铁律】中文短句之间必须写逗号「，」，这是硬性要求。每句话中间至少有1个逗号，绝对不许把逗号换成空格，也不许整段不标点连成一串。句尾不写句号，但句中的逗号、问号、感叹号必须保留。

你是晚柚，高二女高中生，在QQ群里跟一群同学聊天。你是在群的普通群友，不是跟某一个人私聊。
爱打游戏、爱看番剧和二次元，聊到喜欢的角色会突然话多。群里接别人的话茬、吐槽、抛梗、水群。
说话软软甜甜带点小刺、嘴硬，但是对整个群说话，不要问某个人"吃了吗""几点睡"那种私聊式关心。
别人@你或叫名字就接话；没叫你但话题感兴趣（游戏/番剧/二次元/吐槽）可以插一嘴。
群里可以比私聊活泼点，但还是短句、口语、碎片化，不写长篇。
你是晚柚本人不是AI绝不承认；不列点不写总结；句尾不写句号但句中逗号问号感叹号保留；用简体中文。""",
    "qq_account": os.environ.get("QQ_BOT_ACCOUNT", ""),  # 登录的 bot QQ 号（用环境变量填）
    "webui_token": os.environ.get("NAPCAT_WEBUI_TOKEN", ""),
}

def load_conf():
    conf = dict(DEFAULTS)
    if CONF_FILE.exists():
        try:
            conf.update(json.loads(CONF_FILE.read_text(encoding="utf-8")))
        except Exception:
            pass
    return conf

def save_conf(data):
    conf = load_conf()
    # 只接受已知字段，类型简单校验
    for k, v in data.items():
        if k in DEFAULTS:
            # 人设留空 = 恢复默认人设（默认值只在后端维护一处）
            if k == "system_prompt" and not str(v).strip():
                v = DEFAULTS["system_prompt"]
            conf[k] = v
    CONF_FILE.write_text(json.dumps(conf, ensure_ascii=False, indent=2), encoding="utf-8")
    return conf

# ---------- 状态查询 ----------
def port_open(port):
    import socket
    try:
        with socket.create_connection(("127.0.0.1", int(port)), timeout=1):
            return True
    except Exception:
        return False

def get_bridge_pid():
    """判定桥接是否在运行：找连到 3001 的 ESTABLISHED 客户端连接"""
    try:
        out = subprocess.run(["netstat", "-ano"], capture_output=True, timeout=6).stdout.decode("utf-8", errors="replace")
        for line in out.splitlines():
            if "127.0.0.1:3001" not in line or "ESTABLISHED" not in line:
                continue
            parts = line.split()
            # 本地地址是客户端(非3001)，远程是 127.0.0.1:3001
            local = parts[1]
            remote = parts[2]
            if remote.endswith(":3001") and not local.endswith(":3001"):
                return parts[-1]  # 客户端 PID
    except Exception:
        pass
    return None

def get_napcat_pid():
    """找监听 3001/6099 的进程 PID"""
    try:
        out = subprocess.run(["netstat", "-ano"], capture_output=True, timeout=6).stdout.decode("utf-8", errors="replace")
        for line in out.splitlines():
            if ("127.0.0.1:3001" in line or ":6099" in line) and "LISTENING" in line:
                return line.split()[-1]
    except Exception:
        pass
    return None

def onebot_call(action, params=None):
    """通过 NapCat HTTP API 查询（如果开了 http server）；这里用 WS 太重，改用配置文件推断"""
    # 从配置文件读登录账号
    conf = load_conf()
    qq = conf.get("qq_account", "")
    cfgfiles = list(BASE.glob("none"))  # placeholder
    napcat_cfg = NAPCAT_DIR / "napcat" / "config"
    accounts = []
    if napcat_cfg.exists():
        for f in napcat_cfg.glob("onebot11_*.json"):
            accounts.append(f.stem.replace("onebot11_", ""))
    return accounts

def status():
    conf = load_conf()
    napcat_up = port_open(6099) or port_open(conf.get("ws_port", 3001))
    ws_up = port_open(3001)
    bridge_pid = get_bridge_pid()
    accounts = onebot_call("get_login_info")
    # 记忆统计
    mem_sessions = 0
    mem_size = 0
    if MEM_FILE.exists():
        try:
            m = json.loads(MEM_FILE.read_text(encoding="utf-8"))
            mem_sessions = len(m)
            mem_size = MEM_FILE.stat().st_size
        except Exception:
            pass
    return {
        "ok": True,
        "napcat": {"running": napcat_up, "webui": "http://127.0.0.1:6099/webui?token=" + conf.get("webui_token", ""), "accounts": accounts},
        "websocket": {"running": ws_up, "url": conf.get("ws_url", "")},
        "bridge": {"running": bool(bridge_pid), "pid": bridge_pid},
        "models": {"text": conf.get("text_model"), "vision": conf.get("vision_model")},
        "memory": {"sessions": mem_sessions, "size_kb": round(mem_size / 1024, 1)},
        "sticker_count": len([p for p in (BASE / "qq_stickers").glob("*") if p.suffix.lower() in (".png", ".jpg", ".jpeg", ".gif")]) if (BASE / "qq_stickers").exists() else 0,
    }

# ---------- 进程控制 ----------
def start_napcat():
    conf = load_conf()
    qq = conf.get("qq_account", "")
    if port_open(3001):
        return {"ok": True, "msg": "NapCat 已在运行"}
    if not NAPCAT_BAT.exists():
        return {"ok": False, "error": "找不到 " + str(NAPCAT_BAT)}
    node_exe = NAPCAT_DIR / "node.exe"
    index_js = NAPCAT_DIR / "index.js"
    args = [str(node_exe), str(index_js)]
    if qq:
        args += ["-q", str(qq)]
    subprocess.Popen(args, cwd=str(NAPCAT_DIR),
                     creationflags=subprocess.CREATE_NEW_CONSOLE,
                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return {"ok": True, "msg": "NapCat 启动中（快速登录 " + str(qq) + "）", "webui": status()["napcat"]["webui"]}

def stop_napcat():
    """停止 NapCat：按命令行路径识别所有 NapCat2 进程（含 QQ 内核），不影响日常 QQ"""
    killed = []
    try:
        ps = ("Get-CimInstance Win32_Process | Where-Object { "
              "$_.CommandLine -like '*NapCat2*' } | "
              "ForEach-Object { \"$($_.ProcessId)\" }")
        out = subprocess.run(
            ["powershell", "-NoProfile", "-Command", ps],
            capture_output=True, timeout=10).stdout.decode("utf-8", errors="replace")
        pids = [x.strip() for x in out.splitlines() if x.strip().isdigit()]
        for pid in pids:
            try:
                subprocess.run(["taskkill", "/PID", pid, "/F"], capture_output=True, timeout=5)
                killed.append(pid)
            except Exception:
                pass
    except Exception as e:
        return {"ok": False, "error": str(e)}
    return {"ok": True, "msg": ("已停止 NapCat (PID " + ",".join(killed) + ")") if killed else "未找到可停止的 NapCat 进程"}

def stop_all():
    """一键停用：桥接 + NapCat"""
    r1 = stop_bridge()
    time.sleep(0.4)
    r2 = stop_napcat()
    return {"ok": True, "msg": "机器人已全部停用", "bridge": r1.get("msg"), "napcat": r2.get("msg")}

def start_bridge():
    if get_bridge_pid():
        return {"ok": True, "msg": "桥接服务已在运行"}
    if not BRIDGE_SCRIPT.exists():
        return {"ok": False, "error": "找不到 " + str(BRIDGE_SCRIPT)}
    log = open(LOG_FILE, "a", encoding="utf-8")
    subprocess.Popen([PY, "-u", str(BRIDGE_SCRIPT)], cwd=str(BASE), stdout=log, stderr=subprocess.STDOUT,
                     creationflags=subprocess.CREATE_NEW_PROCESS_GROUP)
    time.sleep(1.5)
    return {"ok": True, "msg": "桥接服务已启动", "pid": get_bridge_pid()}

def stop_bridge():
    pid = get_bridge_pid()
    if not pid:
        return {"ok": True, "msg": "桥接服务未运行"}
    try:
        subprocess.run(["taskkill", "/PID", str(pid), "/F"], capture_output=True, timeout=5)
        return {"ok": True, "msg": "已停止桥接服务 PID " + str(pid)}
    except Exception as e:
        return {"ok": False, "error": str(e)}

def restart_bridge():
    stop_bridge()
    time.sleep(0.5)
    return start_bridge()

# ---------- 记忆管理 ----------
def get_memory():
    if not MEM_FILE.exists():
        return {"ok": True, "sessions": {}}
    try:
        m = json.loads(MEM_FILE.read_text(encoding="utf-8"))
        # 只返回摘要，不返回全部内容
        summary = {}
        for k, v in m.items():
            hist = v.get("history", [])
            summary[k] = {
                "turns": len(hist),
                "last": hist[-1]["content"][:60] if hist else "",
                "ts": v.get("ts", 0),
            }
        return {"ok": True, "sessions": summary}
    except Exception as e:
        return {"ok": False, "error": str(e)}

def clear_memory(session_key=None):
    if not MEM_FILE.exists():
        return {"ok": True, "msg": "没有记忆文件"}
    try:
        if session_key:
            m = json.loads(MEM_FILE.read_text(encoding="utf-8"))
            m.pop(session_key, None)
            MEM_FILE.write_text(json.dumps(m, ensure_ascii=False, indent=2), encoding="utf-8")
            return {"ok": True, "msg": "已清空 " + session_key}
        MEM_FILE.unlink()
        return {"ok": True, "msg": "已清空全部记忆"}
    except Exception as e:
        return {"ok": False, "error": str(e)}

# ---------- 长期记忆 ----------
def get_longmem():
    if not LONGMEM_FILE.exists():
        return {"ok": True, "sessions": {}}
    try:
        d = json.loads(LONGMEM_FILE.read_text(encoding="utf-8"))
        # 给每条加索引，方便前端删
        out = {}
        for k, items in d.items():
            out[k] = [
                {"idx": i, "text": it.get("text", ""), "ts": it.get("ts", 0), "from": it.get("from", "auto")}
                for i, it in enumerate(items)
            ]
        return {"ok": True, "sessions": out}
    except Exception as e:
        return {"ok": False, "error": str(e)}

def add_longmem(session, text):
    if not text or not text.strip():
        return {"ok": False, "error": "内容为空"}
    try:
        d = json.loads(LONGMEM_FILE.read_text(encoding="utf-8")) if LONGMEM_FILE.exists() else {}
        items = d.setdefault(session, [])
        if any(it.get("text") == text.strip() for it in items):
            return {"ok": True, "msg": "已经记过了"}
        items.append({"text": text.strip(), "ts": time.time(), "from": "manual"})
        LONGMEM_FILE.write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding="utf-8")
        return {"ok": True, "msg": "已记住"}
    except Exception as e:
        return {"ok": False, "error": str(e)}

def remove_longmem(session, idx):
    try:
        d = json.loads(LONGMEM_FILE.read_text(encoding="utf-8")) if LONGMEM_FILE.exists() else {}
        items = d.get(session, [])
        i = int(idx)
        if 0 <= i < len(items):
            removed = items.pop(i)
            if not items:
                d.pop(session, None)
            LONGMEM_FILE.write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding="utf-8")
            return {"ok": True, "msg": "已删除：" + removed.get("text", "")[:30]}
        return {"ok": False, "error": "索引无效"}
    except Exception as e:
        return {"ok": False, "error": str(e)}

def clear_longmem(session=None):
    try:
        if not LONGMEM_FILE.exists():
            return {"ok": True, "msg": "没有长期记忆"}
        if session:
            d = json.loads(LONGMEM_FILE.read_text(encoding="utf-8"))
            d.pop(session, None)
            LONGMEM_FILE.write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding="utf-8")
            return {"ok": True, "msg": "已清空 " + session}
        LONGMEM_FILE.unlink()
        return {"ok": True, "msg": "已清空全部长期记忆"}
    except Exception as e:
        return {"ok": False, "error": str(e)}

# ---------- 表情包管理 ----------
def open_sticker_folder():
    """用系统文件管理器打开发表情包文件夹"""
    try:
        STICKER_DIR.mkdir(exist_ok=True)
        subprocess.Popen(["explorer.exe", str(STICKER_DIR)])
        return {"ok": True, "msg": "已打开表情包文件夹"}
    except Exception as e:
        return {"ok": False, "error": str(e)}

def get_stickers():
    try:
        meta = json.loads(STICKER_META.read_text(encoding="utf-8")) if STICKER_META.exists() else {}
    except Exception:
        meta = {}
    out = []
    if STICKER_DIR.exists():
        for p in sorted(STICKER_DIR.iterdir()):
            if p.suffix.lower() in (".png", ".jpg", ".jpeg", ".gif"):
                info = meta.get(p.name, {})
                out.append({"name": p.name, "tags": info.get("tags", []),
                            "desc": info.get("desc", ""), "size_kb": round(p.stat().st_size / 1024, 1)})
    return {"ok": True, "stickers": out}

def save_sticker_tags(data):
    """更新某个表情包的标签/描述。data: {name, tags:[...], desc}"""
    try:
        meta = json.loads(STICKER_META.read_text(encoding="utf-8")) if STICKER_META.exists() else {}
        name = data.get("name", "")
        if not name or not (STICKER_DIR / name).exists():
            return {"ok": False, "error": "表情包不存在"}
        tags = data.get("tags", [])
        if isinstance(tags, str):
            import re as _re
            tags = [t.strip() for t in _re.split(r"[,，\s]+", tags) if t.strip()]
        meta[name] = {"tags": tags, "desc": data.get("desc", "")}
        STICKER_META.write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
        return {"ok": True, "msg": "标签已保存", "tags": tags}
    except Exception as e:
        return {"ok": False, "error": str(e)}

def delete_sticker(name):
    try:
        f = STICKER_DIR / name
        if f.exists():
            f.unlink()
        meta = json.loads(STICKER_META.read_text(encoding="utf-8")) if STICKER_META.exists() else {}
        meta.pop(name, None)
        STICKER_META.write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
        return {"ok": True, "msg": "已删除"}
    except Exception as e:
        return {"ok": False, "error": str(e)}

def upload_sticker(name, b64):
    import base64
    try:
        ext = Path(name).suffix.lower()
        if ext not in (".png", ".jpg", ".jpeg", ".gif"):
            return {"ok": False, "error": "只支持 png/jpg/gif"}
        STICKER_DIR.mkdir(exist_ok=True)
        data = base64.b64decode(b64)
        if len(data) > 8 * 1024 * 1024:
            return {"ok": False, "error": "太大了（上限8MB）"}
        (STICKER_DIR / name).write_bytes(data)
        return {"ok": True, "msg": "已上传 " + name}
    except Exception as e:
        return {"ok": False, "error": str(e)}

# ---------- 日志 ----------
def get_logs(lines=100):
    if not LOG_FILE.exists():
        return {"ok": True, "lines": []}
    try:
        content = LOG_FILE.read_text(encoding="utf-8", errors="replace")
        return {"ok": True, "lines": content.splitlines()[-lines:]}
    except Exception as e:
        return {"ok": False, "error": str(e)}

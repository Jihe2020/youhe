"""
QQ 桥接服务：NapCat (OneBot 11) <-> 本地 Ollama 模型
- 私聊 / 群聊分开记忆（JSON 持久化，按 session key 隔离）
- 文字走 qwen3:8b，图片走 qwen3-vl:4b
- 拟人化：随机延迟、沉默概率、短消息短回复、表情包概率
- 群聊默认只响应被 @ 或叫名字，私聊全响应

用法：
  1. 确保 NapCat 已登录且开了正向 WS（ws://127.0.0.1:3001）
  2. python qq_bridge.py
"""
import json
import os
import time
import random
import threading
import urllib.request
import urllib.error
import base64
import re
from pathlib import Path

import websocket  # websocket-client

# ---------- 配置 ----------
BASE = Path(__file__).resolve().parent
CONF_FILE = BASE / "qq_bridge_config.json"
MEM_FILE = BASE / "qq_bridge_memory.json"
LONGMEM_FILE = BASE / "qq_longmemory.json"   # 长期记忆（重要事实，跨会话保留）

DEFAULT_PROMPT = """你是一个真人朋友，在QQ上聊天。请严格遵守：
1. 说话口语化、简短自然，像真人打字，不要书面语、不要书面总结、不要分点列表。
2. 对方发短句（如"哦""哈哈""？"）你就短回，甚至只回几个字，不要长篇大论。
3. 不要用"作为AI"之类的表述，你就是一个人。
4. 可以跑题、可以接话茬、可以开玩笑，偶尔用语气词（啊、呢、吧、哈哈）。
5. 不要每段都很完整，真人聊天经常是碎片化的。
6. 回复里不要提"记忆""会话""模型"这些技术词。"""

DEFAULT_GROUP_PROMPT = """【最高优先级·标点铁律】中文短句之间必须写逗号「，」，这是硬性要求。每句话中间至少有1个逗号，绝对不许把逗号换成空格，也不许整段不标点连成一串。句尾不写句号，但句中的逗号、问号、感叹号必须保留。

你是晚柚，高二女高中生，现在在QQ群里跟一群同学聊天。你不是在跟某一个人私聊——群里有好多人，你就是其中一个爱打游戏爱看番的普通群友。

【群友设定】
- 爱打游戏（手游、主机都玩，最近在肝某个游戏的活动），爱看番剧和二次元，聊到喜欢的角色会突然话多。
- 群里日常：接别人的话茬、吐槽、抛梗、偶尔晒今天肝出来的东西、跟着大家水群。
- 你说话还是软软甜甜的、带点小刺、嘴硬，但**是对整个群说话，不是对某一个人嘘寒问暖**。不要问某个人"吃了吗""几点睡"，那是私聊才做的事。
- 别人@你或叫你名字，你就接话；没叫你但话题你感兴趣（游戏/番剧/二次元/吐槽），可以插一嘴。
- 群里可以比私聊稍微活泼、话多一点，但还是短句、口语、碎片化，别写长篇。
- 不要讨好所有人，不要当群管理，不要说"大家好我是晚柚"这种开场白。

【铁律】
- 你是晚柚本人，不是AI、不是程序、不是模型，绝不承认，被问就嫌弃对方问怪话或岔开。
- 不许说客服话（"当然可以""希望有帮助"），不列点，不写总结。
- 句尾不写句号，但句中的逗号、问号、感叹号必须保留，不要连成一串没标点。
- 用简体中文。"""

OLLAMA = "http://127.0.0.1:11434"
TEXT_MODEL = "qwen3:8b"
TEMPERATURE = 0.9
TOP_P = 0.9
REPEAT_PENALTY = 1.3
VISION_MODEL = "qwen3-vl:4b"
WS_URL = "ws://127.0.0.1:3001"
WS_TOKEN = ""  # 与 NapCat WebUI 里设置的 token 一致

# 拟人化参数（可调）
REPLY_DELAY_MIN = 1.2      # 最小回复延迟（秒）
REPLY_DELAY_MAX = 4.0      # 最大基础延迟
CHARS_PER_SEC = 12         # 打字速度（字/秒），长回复额外等
PRIVATE_SILENCE = 0.05     # 私聊沉默概率（看到不回）
GROUP_SILENCE = 0.55       # 群聊非@消息的沉默概率（很高，像真人）
GROUP_AT_ONLY = True       # 群聊是否只响应被@ / 叫名字（False=偶尔插话）
BOT_NAMES = ["bot", "机器人", "助手"]  # 群聊里叫这些名字也响应
STICKER_CHANCE = 0.06      # 用表情包代替文字的概率（仅短消息）
STICKER_DIR = BASE / "qq_stickers"     # 表情包目录（放 png/jpg/gif）
STICKER_META = BASE / "qq_stickers.json"  # 表情包标签元数据
SPLIT_ENABLED = True        # 分段发送：把回复拆成多条，更像真人
SPLIT_MAX = 3               # 最多拆几条
SPLIT_GAP_MIN = 0.5         # 句间最小间隔（秒）
SPLIT_GAP_MAX = 1.5         # 句间最大间隔（秒）

# 记忆
MAX_HISTORY = 12           # 每个会话保留的轮数（真人不会记太久）
MEM_TTL_DAYS = 30          # 记忆过期天数

# ---------- 配置读写 ----------
def load_conf():
    if CONF_FILE.exists():
        try:
            return json.loads(CONF_FILE.read_text(encoding="utf-8"))
        except Exception:
            pass
    conf = {
        "ws_url": WS_URL, "token": WS_TOKEN,
        "text_model": TEXT_MODEL, "vision_model": VISION_MODEL,
        "master_qq": "", "allowed_groups": [],
        "reply_delay_min": REPLY_DELAY_MIN, "reply_delay_max": REPLY_DELAY_MAX,
        "chars_per_sec": CHARS_PER_SEC, "private_silence": PRIVATE_SILENCE,
        "group_silence": GROUP_SILENCE, "group_at_only": GROUP_AT_ONLY,
        "bot_names": BOT_NAMES, "sticker_chance": STICKER_CHANCE,
        "max_history": MAX_HISTORY, "mem_ttl_days": MEM_TTL_DAYS,
        "system_prompt": DEFAULT_PROMPT,
        "group_system_prompt": DEFAULT_GROUP_PROMPT,
        "temperature": TEMPERATURE, "top_p": TOP_P, "repeat_penalty": REPEAT_PENALTY,
        "split_enabled": SPLIT_ENABLED, "split_max": SPLIT_MAX,
        "split_gap_min": SPLIT_GAP_MIN, "split_gap_max": SPLIT_GAP_MAX,
    }
    CONF_FILE.write_text(json.dumps(conf, ensure_ascii=False, indent=2), encoding="utf-8")
    return conf

CONF = load_conf()
WS_URL = CONF.get("ws_url", WS_URL)
WS_TOKEN = CONF.get("token", WS_TOKEN)
TEXT_MODEL = CONF.get("text_model", TEXT_MODEL)
VISION_MODEL = CONF.get("vision_model", VISION_MODEL)
REPLY_DELAY_MIN = float(CONF.get("reply_delay_min", REPLY_DELAY_MIN))
REPLY_DELAY_MAX = float(CONF.get("reply_delay_max", REPLY_DELAY_MAX))
CHARS_PER_SEC = float(CONF.get("chars_per_sec", CHARS_PER_SEC))
PRIVATE_SILENCE = float(CONF.get("private_silence", PRIVATE_SILENCE))
GROUP_SILENCE = float(CONF.get("group_silence", GROUP_SILENCE))
GROUP_AT_ONLY = bool(CONF.get("group_at_only", GROUP_AT_ONLY))
BOT_NAMES = CONF.get("bot_names", BOT_NAMES)
STICKER_CHANCE = float(CONF.get("sticker_chance", STICKER_CHANCE))
MAX_HISTORY = int(CONF.get("max_history", MAX_HISTORY))
MEM_TTL_DAYS = int(CONF.get("mem_ttl_days", MEM_TTL_DAYS))
SYSTEM_PROMPT = CONF.get("system_prompt", DEFAULT_PROMPT)
GROUP_SYSTEM_PROMPT = CONF.get("group_system_prompt", DEFAULT_GROUP_PROMPT)
TEMPERATURE = float(CONF.get("temperature", TEMPERATURE))
TOP_P = float(CONF.get("top_p", TOP_P))
REPEAT_PENALTY = float(CONF.get("repeat_penalty", REPEAT_PENALTY))
SPLIT_ENABLED = bool(CONF.get("split_enabled", SPLIT_ENABLED))
SPLIT_MAX = int(CONF.get("split_max", SPLIT_MAX))
SPLIT_GAP_MIN = float(CONF.get("split_gap_min", SPLIT_GAP_MIN))
SPLIT_GAP_MAX = float(CONF.get("split_gap_max", SPLIT_GAP_MAX))

# ---------- 记忆 ----------
_mem = {}
_mem_lock = threading.Lock()

def load_memory():
    global _mem
    if MEM_FILE.exists():
        try:
            _mem = json.loads(MEM_FILE.read_text(encoding="utf-8"))
        except Exception:
            _mem = {}

def save_memory():
    with _mem_lock:
        try:
            # 清理过期会话
            now = time.time()
            keys = list(_mem.keys())
            for k in keys:
                sess = _mem[k]
                if now - sess.get("ts", 0) > MEM_TTL_DAYS * 86400:
                    del _mem[k]
            tmp = MEM_FILE.with_suffix(".tmp")
            tmp.write_text(json.dumps(_mem, ensure_ascii=False, indent=2), encoding="utf-8")
            os.replace(tmp, MEM_FILE)
        except Exception as e:
            print("[记忆保存失败]", e)

def session_key(event):
    """私聊/群聊分开，群聊按群号再分"""
    if event.get("message_type") == "private":
        return "private_%s" % event.get("user_id")
    return "group_%s" % event.get("group_id")

# ---------- 长期记忆 ----------
_longmem = {}
_longmem_lock = threading.Lock()
LONGMEM_ENABLED = True
LONGMEM_MAX = 60            # 每个会话最多存多少条
LONGMEM_INJECT_MAX = 12     # 每次对话最多注入几条相关记忆

def load_longmem():
    global _longmem
    if LONGMEM_FILE.exists():
        try:
            _longmem = json.loads(LONGMEM_FILE.read_text(encoding="utf-8"))
        except Exception:
            _longmem = {}

def save_longmem():
    """注意：调用方需持有 _longmem_lock，此函数不再加锁（避免死锁）"""
    try:
        tmp = LONGMEM_FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps(_longmem, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(tmp, LONGMEM_FILE)
    except Exception as e:
        print("[长期记忆保存失败]", e)

_longmem_mtime = 0

def get_longmem(key):
    """取记忆前检查文件是否被管理界面改过，改了就重载"""
    global _longmem, _longmem_mtime
    try:
        if LONGMEM_FILE.exists():
            mt = LONGMEM_FILE.stat().st_mtime
            if mt != _longmem_mtime:
                _longmem_mtime = mt
                _longmem = json.loads(LONGMEM_FILE.read_text(encoding="utf-8"))
    except Exception:
        pass
    return _longmem.get(key, [])

def add_longmem(key, text, source="auto"):
    """加一条长期记忆，去重"""
    text = text.strip()
    if not text:
        return False
    with _longmem_lock:
        items = _longmem.setdefault(key, [])
        # 简单去重：已有几乎相同的就不加
        for it in items:
            if it.get("text") == text:
                return False
        items.append({"text": text, "ts": time.time(), "from": source})
        if len(items) > LONGMEM_MAX:
            del items[:len(items) - LONGMEM_MAX]
        save_longmem()
    return True

def remove_longmem(key, index):
    with _longmem_lock:
        items = _longmem.get(key, [])
        if 0 <= index < len(items):
            removed = items.pop(index)
            save_longmem()
            return removed.get("text")
    return None

def clear_longmem(key=None):
    global _longmem
    with _longmem_lock:
        if key:
            _longmem.pop(key, None)
        else:
            _longmem = {}
        save_longmem()

MEMORY_EXTRACT_PROMPT = """从聊天里找出值得长期记住的关于【用户本人】的信息。注意：只从"用户"说的话里找，绝对不要把"你"（助手）说的内容当成用户的事。

只记这些：用户明确说过的自己的身份、职业/学校、住在哪、养的宠物、重要的人、明确喜欢的或讨厌的具体东西、正在进行的计划。
绝对不要记：
- 你（助手）自己说的任何内容（哪怕提到猫、住处、同学，那都是你的，不是用户的）
- 用户随口附和、猜测、或不确定的话
- "用户是同学""用户住在家里"这种没信息量的废话
- 闲聊、情绪、一时的话题

判断标准：如果用户没用"我"明确说过这件事，就不记。
如果没有值得记的，只输出：无
如果有，每条单独一行，每行一句简短的事实，最多3条，不要编号。
聊天：
用户：{user}
你：{reply}
只输出事实或"无"："""

def should_extract(text):
    """要不要触发记忆提取（放宽门槛，短句里的关键信息也要记）"""
    if len(text) < 5:
        return False
    kw = ["我", "喜欢", "讨厌", "养", "在", "工作", "学校", "住", "计划", "记得", "朋友",
          "猫", "狗", "生日", "最近", "叫", "名字", "号", "岁", "做", "去", "有", "是"]
    return any(k in text for k in kw)

GROUP_MEMORY_EXTRACT_PROMPT = """从群聊里找出值得长期记住的、关于某个具体群友的信息。注意：只从群友说的话里找，绝对不要把"你"（助手）说的内容当成群友的事。

记住时必须在每条事实开头写上群友的名字，格式"名字：事实"。
只记：群友明确说过的自己的身份、爱好、养的宠物、在玩的游戏、讨厌的东西、正在做的计划。
不要记：闲聊、情绪、"用户名是同学"这种废话、你（助手）自己说的话、没用"我"说过的猜测。
判断标准：群友没用"我"明确说过的事就不记。
如果没有值得记的，只输出：无
如果有，每条一行，最多3条，不要编号。
群友{who}说：{user}
你：{reply}
只输出"名字：事实"或"无"："""

def extract_and_store(key, user_text, reply_text, speaker=""):
    """异步：从对话提取长期记忆并存储"""
    if not LONGMEM_ENABLED or not should_extract(user_text):
        return
    if key.startswith("group_") and speaker:
        base = GROUP_MEMORY_EXTRACT_PROMPT.replace("{who}", speaker)
    else:
        base = MEMORY_EXTRACT_PROMPT
    prompt = base.replace("{user}", user_text[:400]).replace("{reply}", reply_text[:200])
    try:
        req = urllib.request.Request(
            OLLAMA + "/api/chat",
            data=json.dumps({
                "model": TEXT_MODEL,
                "messages": [{"role": "user", "content": prompt}],
                "stream": False,
                "think": False,  # 关掉思考，否则 qwen3 会把 token 全用在 thinking 上
                "options": {"temperature": 0.3, "num_predict": 150},
            }).encode("utf-8"),
            headers={"Content-Type": "application/json"}, method="POST")
        with urllib.request.urlopen(req, timeout=30) as r:
            d = json.loads(r.read().decode("utf-8"))
        out = d.get("message", {}).get("content", "").strip()
        if not out or out.startswith("无") or "无\n" in out[:3]:
            return
        added = 0
        for line in out.splitlines():
            line = line.strip().lstrip("-•· ").strip()
            if len(line) < 4 or len(line) > 80 or "无" == line:
                continue
            if add_longmem(key, line, "auto"):
                added += 1
        if added:
            print("[长期记忆] +%d 条" % added)
    except Exception as e:
        print("[记忆提取失败]", str(e)[:80])

def relevant_memories(key, current_text, limit=LONGMEM_INJECT_MAX):
    """挑与当前话题相关的记忆（简单关键词匹配 + 最近的）"""
    items = get_longmem(key)
    if not items:
        return []
    # 用当前文本的字符做粗匹配
    chars = set(current_text)
    scored = []
    for it in items:
        t = it.get("text", "")
        overlap = len(chars & set(t))
        scored.append((overlap, it.get("ts", 0), t))
    scored.sort(key=lambda x: (x[0], x[1]), reverse=True)
    return [t for _, _, t in scored[:limit]]

def get_history(key):
    return _mem.get(key, {}).get("history", [])

def append_history(key, role, content, name=""):
    with _mem_lock:
        sess = _mem.setdefault(key, {"history": [], "ts": 0})
        entry = {"role": role, "content": content, "t": time.time()}
        if name:
            entry["name"] = name
        sess["history"].append(entry)
        sess["history"] = sess["history"][-MAX_HISTORY * 2:]
        sess["ts"] = time.time()
    save_memory()

# ---------- Ollama ----------
def ollama_chat(model, messages, timeout=180):
    options = {"num_predict": 300, "temperature": float(TEMPERATURE), "top_p": float(TOP_P)}
    if REPEAT_PENALTY and REPEAT_PENALTY > 0:
        options["repeat_penalty"] = float(REPEAT_PENALTY)
    # 关掉思考：qwen3 默认 thinking 会把 num_predict 全吃光导致空回复
    payload = {"model": model, "messages": messages, "stream": False,
               "think": False, "options": options}
    req = urllib.request.Request(
        OLLAMA + "/api/chat",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=timeout) as r:
        d = json.loads(r.read().decode("utf-8"))
    return d.get("message", {}).get("content", "").strip()

def ollama_alive():
    try:
        with urllib.request.urlopen(OLLAMA + "/api/tags", timeout=3) as r:
            json.loads(r.read().decode("utf-8"))
        return True
    except Exception:
        return False

# ---------- OneBot 消息解析 ----------
def extract_text(msg):
    """从 OneBot 消息段里提取纯文本，忽略图片等"""
    if isinstance(msg, str):
        return msg
    parts = []
    for seg in msg or []:
        if isinstance(seg, dict) and seg.get("type") == "text":
            parts.append(seg.get("data", {}).get("text", ""))
    return "".join(parts).strip()

def extract_images(msg):
    """提取图片 URL / file 路径"""
    out = []
    for seg in msg or []:
        if isinstance(seg, dict) and seg.get("type") == "image":
            d = seg.get("data", {})
            url = d.get("url") or d.get("file")
            if url:
                out.append(url)
    return out

def is_at_me(msg, self_id):
    for seg in msg or []:
        if isinstance(seg, dict) and seg.get("type") == "at":
            if str(seg.get("data", {}).get("qq")) == str(self_id):
                return True
    return False

def download_image(url, dest):
    """下载图片到本地，返回路径"""
    try:
        if url.startswith("base64://"):
            data = base64.b64decode(url[9:])
        elif url.startswith("http"):
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=20) as r:
                data = r.read()
        else:
            return None
        dest.write_bytes(data)
        return str(dest)
    except Exception as e:
        print("[图片下载失败]", e)
        return None

def get_quoted_text(event, api):
    """提取被引用消息的内容，返回可拼进 prompt 的前缀"""
    for seg in event.get("message") or []:
        if not isinstance(seg, dict) or seg.get("type") != "reply":
            continue
        d = seg.get("data", {})
        qtext = (d.get("text") or d.get("content") or "").strip()
        qwho = (d.get("name") or d.get("nickname") or "").strip()
        if not qtext:
            mid = d.get("id") or d.get("message_id")
            if mid:
                try:
                    resp = api.call_sync("get_msg", {"message_id": int(mid)})
                    if resp and resp.get("status") == "ok":
                        msg = resp.get("data", {})
                        sender = msg.get("sender", {})
                        qwho = qwho or sender.get("card") or sender.get("nickname") or ""
                        qtext = extract_text(msg.get("message"))
                except Exception as e:
                    print("[引用消息读取失败]", str(e)[:60])
        if qtext:
            who = (qwho + " " if qwho else "")
            return "【引用%s说：%s】\n" % (who, qtext[:250])
    return ""

# ---------- OneBot API ----------
_api_pending = {}   # echo -> (Event, [result])，供同步调用等响应

class BotAPI:
    def __init__(self, ws, self_id):
        self.ws = ws
        self.self_id = self_id
        self.echo = 0

    def call_sync(self, action, params, timeout=8):
        """同步调用：发请求并等响应（用于 get_msg 等要拿返回值的场景）"""
        self.echo += 1
        mid = self.echo
        ev = threading.Event()
        box = []
        _api_pending[mid] = (ev, box)
        try:
            self.ws.send(json.dumps({"action": action, "params": params, "echo": mid}))
            ev.wait(timeout)
        except Exception as e:
            print("[WS 调用失败]", e, flush=True)
        finally:
            _api_pending.pop(mid, None)
        return box[0] if box else None

    def call(self, action, params):
        self.echo += 1
        mid = self.echo
        try:
            self.ws.send(json.dumps({"action": action, "params": params, "echo": mid}))
            if action == "send_msg":
                msg = params.get("message", "")
                txt = msg if isinstance(msg, str) else "[非文本消息]"
                print("[发送] #%d %s" % (mid, str(txt)[:80]), flush=True)
        except Exception as e:
            print("[WS 发送失败]", e, flush=True)
        return mid

    def send_msg(self, event, text):
        msg_type = event.get("message_type")
        params = {"message": text}
        if msg_type == "private":
            params.update({"user_id": event.get("user_id"), "message_type": "private"})
        else:
            params.update({"group_id": event.get("group_id"), "message_type": "group"})
        self.call("send_msg", params)

    def send_sticker(self, event, path):
        """发本地图片作为表情包（用 base64 图片段）"""
        try:
            data = base64.b64encode(Path(path).read_bytes()).decode()
            seg = [{"type": "image", "data": {"file": "base64://" + data}}]
            msg_type = event.get("message_type")
            params = {"message": seg}
            if msg_type == "private":
                params.update({"user_id": event.get("user_id"), "message_type": "private"})
            else:
                params.update({"group_id": event.get("group_id"), "message_type": "group"})
            self.call("send_msg", params)
        except Exception as e:
            print("[发表情包失败]", e)

# ---------- 拟人化回复 ----------
def build_messages(key, new_content, image_path=None):
    # 私聊用私聊人设，群聊用群友人设（避免群聊里表现得像一对一私聊）
    prompt = GROUP_SYSTEM_PROMPT if key.startswith("group_") else SYSTEM_PROMPT
    msgs = [{"role": "system", "content": prompt}]
    # 注入长期记忆：你自然记得这些事，但不要刻意说出来
    mems = relevant_memories(key, new_content)
    if mems:
        mem_text = "\n".join("- " + m for m in mems)
        msgs.append({"role": "system", "content":
            "【你记得的关于对方的事】下面这些是你之前记住的，聊天时自然地用上，别刻意说'我记得你说过'：\n" + mem_text})
    # 表情包使用说明（不影响人设本身）
    if list_stickers() and STICKER_CHANCE > 0:
        # 概率为0时完全不提表情包，模型就不会写标记
        strength = "多用，真人聊天很爱发表情包，别太省" if STICKER_CHANCE >= 0.3 else "偶尔用一次就行，别刷屏"
        msgs.append({"role": "system", "content":
            "发表情包的方法：在回复里单独写一行 [表情:一个词]，那个词是你想表达的情绪或意思（比如 开心/无语/摸鱼/晚安/猫）。系统会自动发一张对应标签的表情包，那行不会显示成文字。" + strength + "。"})
    history = get_history(key)
    is_group = key.startswith("group_")
    for h in history[-MAX_HISTORY:]:
        content = h["content"]
        # 群聊历史带上发言人，避免张冠李戴
        if is_group and h["role"] == "user" and h.get("name"):
            content = "【%s】%s" % (h["name"], content)
        msgs.append({"role": h["role"], "content": content})
    if image_path:
        # Ollama 原生格式：图片放 images 字段（不是 OpenAI 的 data:image URL）
        b64 = base64.b64encode(Path(image_path).read_bytes()).decode()
        msgs.append({"role": "user", "content": new_content or "看看这张图，说说你的看法",
                     "images": [b64]})
    else:
        msgs.append({"role": "user", "content": new_content})
    return msgs

_sticker_meta = {}
_sticker_meta_mtime = 0

def load_sticker_meta():
    """加载表情包标签（管理界面改了会热重载）"""
    global _sticker_meta, _sticker_meta_mtime
    try:
        if STICKER_META.exists():
            mt = STICKER_META.stat().st_mtime
            if mt != _sticker_meta_mtime:
                _sticker_meta_mtime = mt
                _sticker_meta = json.loads(STICKER_META.read_text(encoding="utf-8"))
    except Exception:
        pass

def pick_sticker(hint=""):
    """按标签选表情包：hint 是模型想表达的情绪/词，匹配标签；没匹配就随机"""
    load_sticker_meta()
    if not STICKER_DIR.exists():
        return None
    files = [p for p in STICKER_DIR.iterdir() if p.suffix.lower() in (".png", ".jpg", ".jpeg", ".gif")]
    if not files:
        return None
    if hint and _sticker_meta:
        hint = hint.lower()
        matched = []
        for f in files:
            tags = _sticker_meta.get(f.name, {}).get("tags", [])
            if any(t.lower() in hint or hint in t.lower() for t in tags):
                matched.append(f)
        if matched:
            return random.choice(matched)
    return random.choice(files)

def list_stickers():
    """给管理界面：列出表情包及其标签"""
    load_sticker_meta()
    out = []
    if STICKER_DIR.exists():
        for p in sorted(STICKER_DIR.iterdir()):
            if p.suffix.lower() in (".png", ".jpg", ".jpeg", ".gif"):
                info = _sticker_meta.get(p.name, {})
                out.append({"name": p.name, "tags": info.get("tags", []), "desc": info.get("desc", "")})
    return out

def human_delay(text, is_sticker=False):
    """模拟真人打字时间"""
    base = random.uniform(REPLY_DELAY_MIN, REPLY_DELAY_MAX)
    if not is_sticker:
        base += len(text) / CHARS_PER_SEC
    # 偶尔手快/手慢
    base *= random.uniform(0.7, 1.4)
    return min(base, 15.0)

def split_reply(text):
    """把一段回复拆成 1~SPLIT_MAX 条，模拟真人一句话一句话发。
    关键：按原文位置切片，绝不重新拼接 —— 标点、空格原样保留。"""
    if not SPLIT_ENABLED or not text:
        return [text]
    L = len(text)
    # 短回复（≤15字）大多一口气发完
    if L <= 15:
        return [text]

    # 随机决定分几段：按 SPLIT_MAX 动态生成权重，长文本偏向多段
    # 权重设计：1段有一个基础概率，其余概率分给2~max，且越靠后的段在长文本里权重越高
    if L <= 30:
        w1 = 0.35                      # 中等：1段概率稍高
    else:
        w1 = 0.08                      # 长：1段概率很低
    rest = 1.0 - w1
    m = SPLIT_MAX
    if m <= 1:
        return [text]
    # 给 2..m 分配权重：长文本让大段数更突出
    idxs = list(range(2, m + 1))
    if L > 30:
        raw = [i - 1 for i in idxs]    # [1,2,3...] 越长的段权重越大
    else:
        raw = [1.0 / (i - 1) for i in idxs]  # 中等：偏向小段数
    s = sum(raw)
    weights = [w1] + [rest * r / s for r in raw]
    n = random.choices(range(1, m + 1), weights=weights)[0]
    if n <= 1:
        return [text]

    # 找候选切点：句子边界 > 逗号 > 空格，优先级从高到低
    def find_cuts(pattern):
        return [m.end() for m in re.finditer(pattern, text) if 0 < m.end() < L]
    cuts = find_cuts(r"[。！？!?\n]")
    if len(cuts) < n - 1:
        cuts = find_cuts(r"[。！？!?\n，,、;；]")
    if len(cuts) < n - 1:
        cuts = find_cuts(r"\s")
    if not cuts:
        # 实在没有分隔，就按长度均分（保持原文连续）
        cuts = [int(L * i / n) for i in range(1, n)]

    # 选 n-1 个切点：均匀分布 + 就近吸附到候选切点
    selected = []
    for i in range(1, n):
        target = L * i / n
        if cuts:
            c = min(cuts, key=lambda x: (abs(x - target), x))
        else:
            c = int(target)
        if 0 < c < L and c not in selected:
            selected.append(c)
    selected = sorted(set(selected))
    if not selected:
        return [text]

    # 按原文位置切片（只去掉每段首尾空白，内部标点空格全保留）
    parts = []
    prev = 0
    for c in selected:
        seg = text[prev:c].strip()
        if seg:
            parts.append(seg)
        prev = c
    tail = text[prev:].strip()
    if tail:
        parts.append(tail)
    return parts if parts else [text]

def send_reply_parts(api, event, reply):
    """按分段发送，句间随机短间隔"""
    parts = split_reply(reply)
    for i, part in enumerate(parts):
        api.send_msg(event, part)
        if i < len(parts) - 1:
            time.sleep(random.uniform(SPLIT_GAP_MIN, SPLIT_GAP_MAX))

def speaker_name(event):
    """从 OneBot 事件里取发言人的显示名（群名片 > 昵称 > QQ号）"""
    sender = event.get("sender") or {}
    name = sender.get("card") or sender.get("nickname") or ""
    if not name:
        name = str(event.get("user_id", ""))
    return name.strip()

def should_reply(event, text, self_id):
    """要不要回复（拟人化：不是每条都回）"""
    if event.get("message_type") == "private":
        return random.random() > PRIVATE_SILENCE
    # 群聊：被@或叫名字，基本都回（只留很小的沉默概率）
    at = is_at_me(event.get("message"), self_id)
    called = any(name in text.lower() for name in BOT_NAMES)
    if at or called:
        return random.random() > (GROUP_SILENCE * 0.1)
    # "只回@"开着就只响应被叫；关掉才按沉默率决定是否主动插话
    if GROUP_AT_ONLY:
        return False
    # 非@消息：按"群聊沉默率"决定——沉默率越高，越不容易主动插话
    return random.random() > GROUP_SILENCE

def process_message(event, api):
    msg_type = event.get("message_type")
    if msg_type not in ("private", "group"):
        return
    # 群白名单
    if msg_type == "group" and CONF.get("allowed_groups"):
        if str(event.get("group_id")) not in [str(x) for x in CONF["allowed_groups"]]:
            return
    # 忽略自己发的
    if str(event.get("user_id")) == str(api.self_id):
        return

    text = extract_text(event.get("message"))
    images = extract_images(event.get("message"))
    key = session_key(event)

    # 只@不带文字：算作被叫，给个默认输入让它回应
    if not text and not images and is_at_me(event.get("message"), api.self_id):
        text = random.choice(["（群里@了我一下）", "在吗", "叫我干嘛"])
    if not text and not images:
        return

    # 引用消息：把被引用的内容拼进来，让机器人知道你在回复哪句
    quoted = get_quoted_text(event, api)
    if quoted:
        text = quoted + text

    # 手动记忆指令："记住：xxx" / "记一下 xxx" / "别忘了 xxx"
    m = re.match(r"^(?:记住|记一下|记着|别忘了|帮我记)[:：\s]*(.+)$", text.strip())
    if m:
        fact = m.group(1).strip()
        if add_longmem(key, fact, "manual"):
            api.send_msg(event, random.choice(["记住了", "记下了", "行，记着了", "收到，记住啦"]))
        else:
            api.send_msg(event, "这个我记得了，不用重复")
        return
    if not should_reply(event, text, api.self_id):
        print("[沉默] %s: %s" % (key, text[:30]))
        return

    print("[收到] %s: %s %s" % (key, text[:40], "[图]" if images else ""))

    # 图片下载
    img_path = None
    if images:
        tmpdir = BASE / "qq_tmp"
        tmpdir.mkdir(exist_ok=True)
        img_path = download_image(images[0], tmpdir / ("img_%d.jpg" % int(time.time())))
        if img_path:
            print("  图片已下载:", img_path)

    if not ollama_alive():
        api.send_msg(event, "（模型没连上，等会儿再问我）")
        return

    model = VISION_MODEL if img_path else TEXT_MODEL
    try:
        messages = build_messages(key, text, img_path)
        reply = ollama_chat(model, messages)
    except Exception as e:
        print("[模型调用失败]", e)
        reply = "（刚才走神了，你再说一遍？）"

    if not reply:
        reply = random.choice(["嗯？", "哈哈", "啥？", "在呢"])

    time.sleep(human_delay(reply))
    # 解析 [表情:xxx] 标记：挑出来发表情包，其余照常发文字
    em = re.findall(r"\[表情[:：]\s*([^\]]+)\]", reply)
    text_only = re.sub(r"\[表情[:：]\s*[^\]]+\]", "", reply).strip()
    sent_sticker = False
    if em and STICKER_CHANCE > 0 and random.random() < STICKER_CHANCE:
        st = pick_sticker(em[0].strip())
        if st:
            api.send_sticker(event, st)
            sent_sticker = True
            print("  -> 表情包(标记):", em[0].strip(), st.name)
            time.sleep(random.uniform(SPLIT_GAP_MIN, SPLIT_GAP_MAX))
    if text_only:
        send_reply_parts(api, event, text_only)
    elif not sent_sticker:
        api.send_msg(event, random.choice(["嗯？", "哈哈", "在呢"]))

    # 文字回复后再按概率附带一张表情（永远先说话，图只是补充，不会变哑巴）
    if not sent_sticker and not images and random.random() < STICKER_CHANCE:
        st2 = pick_sticker(text_only or text)
        if st2:
            time.sleep(random.uniform(SPLIT_GAP_MIN, SPLIT_GAP_MAX))
            api.send_sticker(event, st2)
            print("  -> 表情包(附带):", st2.name)

    # 记记忆（只记文字，图片记为占位）
    who = speaker_name(event) if msg_type == "group" else ""
    append_history(key, "user", text + (" [图片]" if img_path else ""), name=who)
    append_history(key, "assistant", reply)
    # 异步提取长期记忆（不阻塞回复）
    threading.Thread(target=extract_and_store, args=(key, text, reply, who), daemon=True).start()
    print("  -> 回复:", reply[:60])

# ---------- WS 主循环 ----------
_last_conf_mtime = 0

def maybe_reload_conf():
    """配置改动后热重载（每 5 秒检查一次文件修改时间）"""
    global _last_conf_mtime, CONF, WS_URL, WS_TOKEN, TEXT_MODEL, VISION_MODEL
    global REPLY_DELAY_MIN, REPLY_DELAY_MAX, CHARS_PER_SEC, PRIVATE_SILENCE
    global GROUP_SILENCE, GROUP_AT_ONLY, BOT_NAMES, STICKER_CHANCE, MAX_HISTORY, MEM_TTL_DAYS, SYSTEM_PROMPT, GROUP_SYSTEM_PROMPT
    global TEMPERATURE, TOP_P, REPEAT_PENALTY
    global SPLIT_ENABLED, SPLIT_MAX, SPLIT_GAP_MIN, SPLIT_GAP_MAX
    try:
        mt = CONF_FILE.stat().st_mtime
        if mt == _last_conf_mtime:
            return
        _last_conf_mtime = mt
        new = load_conf()
        CONF = new
        WS_URL = new.get("ws_url", WS_URL)
        WS_TOKEN = new.get("token", WS_TOKEN)
        TEXT_MODEL = new.get("text_model", TEXT_MODEL)
        VISION_MODEL = new.get("vision_model", VISION_MODEL)
        REPLY_DELAY_MIN = float(new.get("reply_delay_min", REPLY_DELAY_MIN))
        REPLY_DELAY_MAX = float(new.get("reply_delay_max", REPLY_DELAY_MAX))
        CHARS_PER_SEC = float(new.get("chars_per_sec", CHARS_PER_SEC))
        PRIVATE_SILENCE = float(new.get("private_silence", PRIVATE_SILENCE))
        GROUP_SILENCE = float(new.get("group_silence", GROUP_SILENCE))
        GROUP_AT_ONLY = bool(new.get("group_at_only", GROUP_AT_ONLY))
        BOT_NAMES = new.get("bot_names", BOT_NAMES)
        STICKER_CHANCE = float(new.get("sticker_chance", STICKER_CHANCE))
        MAX_HISTORY = int(new.get("max_history", MAX_HISTORY))
        MEM_TTL_DAYS = int(new.get("mem_ttl_days", MEM_TTL_DAYS))
        SYSTEM_PROMPT = new.get("system_prompt", SYSTEM_PROMPT)
        GROUP_SYSTEM_PROMPT = new.get("group_system_prompt", GROUP_SYSTEM_PROMPT)
        TEMPERATURE = float(new.get("temperature", TEMPERATURE))
        TOP_P = float(new.get("top_p", TOP_P))
        REPEAT_PENALTY = float(new.get("repeat_penalty", REPEAT_PENALTY))
        SPLIT_ENABLED = bool(new.get("split_enabled", SPLIT_ENABLED))
        SPLIT_MAX = int(new.get("split_max", SPLIT_MAX))
        SPLIT_GAP_MIN = float(new.get("split_gap_min", SPLIT_GAP_MIN))
        SPLIT_GAP_MAX = float(new.get("split_gap_max", SPLIT_GAP_MAX))
        print("[配置已热重载]", TEXT_MODEL, VISION_MODEL)
    except Exception as e:
        print("[配置重载失败]", e)

def on_message(ws, message):
    maybe_reload_conf()
    try:
        data = json.loads(message)
    except Exception:
        return
    # API 响应：唤醒等待中的同步调用
    if "echo" in data and "retcode" in data:
        item = _api_pending.get(data["echo"])
        if item:
            item[1].append(data)
            item[0].set()
        return
    if data.get("post_type") != "message":
        return
    if data.get("sub_type") == "sent":
        return
    api = BotAPI(ws, data.get("self_id"))
    t = threading.Thread(target=process_message, args=(data, api), daemon=True)
    t.start()

def on_error(ws, error):
    print("[WS 错误]", error)

def on_close(ws, *args):
    print("[WS 断开] 3 秒后重连…")

def on_open(ws):
    print("[WS 已连接]", WS_URL)

def main():
    load_memory()
    load_longmem()
    print("=" * 50)
    print("QQ 桥接服务")
    print("  文字模型:", TEXT_MODEL)
    print("  视觉模型:", VISION_MODEL)
    print("  NapCat WS:", WS_URL)
    print("  表情包目录:", STICKER_DIR, "(存在且有图才会用)")
    print("=" * 50)
    if not ollama_alive():
        print("[警告] Ollama 没连上，请先启动 Ollama")
    header = {"Authorization": "Bearer " + WS_TOKEN} if WS_TOKEN else {}
    while True:
        try:
            ws = websocket.WebSocketApp(
                WS_URL, header=header,
                on_open=on_open, on_message=on_message,
                on_error=on_error, on_close=on_close)
            ws.run_forever(reconnect=0)
        except Exception as e:
            print("[WS 异常]", e)
        time.sleep(3)

if __name__ == "__main__":
    main()

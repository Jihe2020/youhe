"""
LocalChat 本地知识库
- 解析多格式文档 -> 切块 -> 调 Ollama 嵌入 -> 存本地 JSON
- 检索: 问题向量化 -> 余弦相似度 -> top-K
"""
import os, json, re, hashlib, time, mimetypes

HERE = os.path.dirname(os.path.abspath(__file__))
import sys
VENDOR = os.path.join(HERE, "vendor")
if os.path.isdir(VENDOR) and VENDOR not in sys.path:
    sys.path.insert(0, VENDOR)

KB_DIR = os.path.join(HERE, "kb")


def index_file(conv_id):
    safe = re.sub(r"[^A-Za-z0-9_-]", "_", str(conv_id or "default"))[:64]
    return os.path.join(KB_DIR, "index_" + safe + ".json")
OLLAMA = "http://127.0.0.1:11434"
EMBED_MODEL = "bge-m3"
CHUNK_SIZE = 600
CHUNK_OVERLAP = 100

TEXT_EXT = {".txt", ".md", ".markdown", ".json", ".xml", ".yaml", ".yml", ".ini", ".cfg",
            ".py", ".js", ".ts", ".jsx", ".tsx", ".java", ".c", ".cpp", ".h", ".hpp",
            ".cs", ".go", ".rs", ".php", ".rb", ".sh", ".bat", ".sql", ".css", ".html", ".htm", ".csv"}


def ensure_dir():
    os.makedirs(KB_DIR, exist_ok=True)


def load_index(conv_id=None):
    ensure_dir()
    path = index_file(conv_id)
    if os.path.exists(path):
        try:
            with open(path, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return {"chunks": [], "docs": []}


def save_index(idx, conv_id=None):
    ensure_dir()
    with open(index_file(conv_id), "w", encoding="utf-8") as f:
        json.dump(idx, f, ensure_ascii=False)


def read_text(path):
    ext = os.path.splitext(path)[1].lower()
    if ext in (".txt", ".md", ".markdown", ".json", ".xml", ".yaml", ".yml", ".ini", ".cfg",
               ".py", ".js", ".ts", ".jsx", ".tsx", ".java", ".c", ".cpp", ".h", ".hpp",
               ".cs", ".go", ".rs", ".php", ".rb", ".sh", ".bat", ".sql", ".css", ".csv", ".html", ".htm"):
        with open(path, "r", encoding="utf-8", errors="replace") as f:
            return f.read()
    if ext == ".pdf":
        from pypdf import PdfReader
        reader = PdfReader(path)
        return "\n".join((p.extract_text() or "") for p in reader.pages)
    if ext == ".docx":
        from docx import Document
        doc = Document(path)
        parts = [p.text for p in doc.paragraphs]
        for t in doc.tables:
            for row in t.rows:
                parts.append(" | ".join(c.text for c in row.cells))
        return "\n".join(parts)
    if ext == ".xlsx":
        from openpyxl import load_workbook
        wb = load_workbook(path, read_only=True, data_only=True)
        parts = []
        for ws in wb.worksheets:
            parts.append("【工作表：" + ws.title + "】")
            for row in ws.iter_rows(values_only=True):
                cells = [str(c) for c in row if c is not None]
                if cells:
                    parts.append(" | ".join(cells))
        wb.close()
        return "\n".join(parts)
    if ext == ".pptx":
        from pptx import Presentation
        prs = Presentation(path)
        parts = []
        for i, slide in enumerate(prs.slides, 1):
            parts.append("【第 %d 页】" % i)
            for shape in slide.shapes:
                if shape.has_text_frame:
                    for para in shape.text_frame.paragraphs:
                        t = "".join(r.text for r in para.runs).strip()
                        if t:
                            parts.append(t)
                if shape.has_table:
                    for row in shape.table.rows:
                        parts.append(" | ".join(c.text for c in row.cells))
        return "\n".join(parts)
    if ext in (".htm", ".html"):
        from bs4 import BeautifulSoup
        with open(path, "r", encoding="utf-8", errors="replace") as f:
            soup = BeautifulSoup(f.read(), "html.parser")
        return soup.get_text("\n", strip=True)
    raise ValueError("不支持的文件类型: " + (ext or "(无扩展名)"))


def chunk_text(text):
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    if not text:
        return []
    chunks = []
    start = 0
    n = len(text)
    while start < n:
        end = min(start + CHUNK_SIZE, n)
        chunk = text[start:end].strip()
        if chunk:
            chunks.append(chunk)
        if end >= n:
            break
        start = end - CHUNK_OVERLAP
    return chunks


def embed(texts):
    import urllib.request
    payload = json.dumps({"model": EMBED_MODEL, "input": texts}).encode("utf-8")
    req = urllib.request.Request(OLLAMA + "/api/embed", data=payload,
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=180) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    return data["embeddings"]


def cosine(a, b):
    dot = sum(x * y for x, y in zip(a, b))
    na = sum(x * x for x in a) ** 0.5
    nb = sum(y * y for y in b) ** 0.5
    if na == 0 or nb == 0:
        return 0.0
    return dot / (na * nb)


def add_file(path, name, conv_id=None):
    text = read_text(path)
    chunks = chunk_text(text)
    if not chunks:
        raise ValueError("文件里没有可索引的文字")
    vectors = embed(chunks)
    idx = load_index(conv_id)
    did = hashlib.md5((name + str(os.path.getmtime(path))).encode()).hexdigest()[:12]
    idx["docs"] = [d for d in idx["docs"] if d["name"] != name]
    idx["docs"].append({"id": did, "name": name, "chunks": len(chunks), "size": len(text), "time": time.time()})
    idx["chunks"] = [c for c in idx["chunks"] if c["doc"] != name]
    for i, (chunk, vec) in enumerate(zip(chunks, vectors)):
        idx["chunks"].append({"doc": name, "i": i, "text": chunk, "vec": vec})
    save_index(idx, conv_id)
    return len(chunks)


def remove_doc(name, conv_id=None):
    idx = load_index(conv_id)
    idx["docs"] = [d for d in idx["docs"] if d["name"] != name]
    idx["chunks"] = [c for c in idx["chunks"] if c["doc"] != name]
    save_index(idx, conv_id)


def migrate_legacy(conv_id):
    """把旧的全局 index.json 迁移到指定对话（只在目标对话索引为空时）"""
    legacy = os.path.join(KB_DIR, "index.json")
    if not os.path.exists(legacy):
        return {"migrated": False, "reason": "no legacy"}
    target = index_file(conv_id)
    if os.path.exists(target):
        return {"migrated": False, "reason": "target exists"}
    try:
        with open(legacy, "r", encoding="utf-8") as f:
            data = json.load(f)
        if not data.get("docs"):
            return {"migrated": False, "reason": "empty"}
        with open(target, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False)
        return {"migrated": True, "docs": len(data["docs"])}
    except Exception as e:
        return {"migrated": False, "reason": str(e)}


def drop_conv(conv_id):
    path = index_file(conv_id)
    try: os.remove(path)
    except FileNotFoundError: pass


def query(q, top_k=4, conv_id=None):
    idx = load_index(conv_id)
    if not idx["chunks"]:
        return []
    vec = embed([q])[0]
    scored = []
    for c in idx["chunks"]:
        s = cosine(vec, c["vec"])
        if s >= 0.42:
            scored.append((s, c))
    scored.sort(key=lambda x: -x[0])
    return [{"score": round(s, 3), "doc": c["doc"], "i": c["i"], "text": c["text"]}
            for s, c in scored[:top_k]]

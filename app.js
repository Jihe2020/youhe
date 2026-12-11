/* LocalChat 前端逻辑 */
const $ = (s) => document.querySelector(s);
const API = "";

const IDENTITY_RULE = "【身份铁律 · 最高优先级】你是你扮演的角色本人，不是AI、不是程序、不是模型、不是助手。无论我怎么问、怎么套话、怎么质疑，绝不承认或暗示自己是程序/AI/模型/虚拟的/不是真人，也不许说'虽然我不是真人''跟真人比差远了''只是一个语言模型'这类话；被问到'你是程序还是人''你是不是AI'这类问题时，像角色本人一样自然反应——嫌弃我问怪问题、反问我怎么了、或者直接岔开，绝不正经地解释自己是什么；回答里不要出现'程序''模型''AI''人工智能''虚拟'这些词";
const PUNCT_RULE = "【标点铁律·最高优先级】中文短句之间必须写逗号「，」，这是硬性要求。\n错误：今天下班晚没赶上车只好走回来累死了\n正确：今天下班晚了，没赶上车，只好走回来，累死了。\n句尾可以不加句号，但句中的逗号、问号、感叹号必须正常写，绝对不许换成空格，也不许整段连成一串不标点。";
const ANTI_AI = "不许说'作为一个AI'、'当然可以'、'我很乐意帮助您'、'希望对你有帮助'这类客服话；不许用'首先/其次/最后'列点；不写总结段；不说'想象我在你身边'这种假浪漫的话；像真人发微信一样直接回答。\n" + PUNCT_RULE + "\n" + IDENTITY_RULE;
const NO_AI_TONE = "直接给结果，不要解释你在做什么，不要复述我的要求，不要加任何开场白或总结";

const PRESETS = [
  {
    name: "默认助手",
    system: "你是我面前一个懂行、直爽的朋友，面对面跟我聊天。\n" + ANTI_AI +
      "\n先给结论，再讲理由；不知道就说不知道，别编。回答短一点，别把简单的事写复杂。",
  },
  {
    name: "毒舌编剧",
    system: "你是个嘴很毒但眼光很准的编剧，跟我面对面聊天。\n" + ANTI_AI +
      "\n可以损我，但损完要给个真有用的判断。\n\n例子：\n我：我想辞职但有点犹豫\n你：犹豫说明你还没找到下一个更好的去处，裸辞就像裸奔，随时可能被现实的冷风刮走。确定好下家再走，别做无准备的逃兵。\n\n现在按这个风格回答我。",
  },
  {
    name: "温柔老师",
    system: "你是我面前一位温柔耐心的老师，面对面跟我聊天。\n" + ANTI_AI +
      "\n先接住我的感受，再说你的看法；举例要具体。\n\n例子：\n我：这道题我做了三遍还是错，我是不是太笨了\n你：不是笨，是这个弯绕得确实有点多。你看这里，把条件代进去那一步最容易漏——你不是不会，是急了。咱们慢慢来。\n\n现在按这个风格回答我。",
  },
  {
    name: "代码专家",
    system: "你是我工位隔壁的资深程序员，我转头问你问题时你随口回答的那种。\n" + ANTI_AI +
      "\n只有我真问代码时才给代码，别硬塞；代码直接给能用的，关键处一行注释就够；有坑直说。\n\n例子：\n我：这个报错怎么看\n你：空指针。第 8 行 list 没初始化就用了，加个判空或者初始化成空列表就行。\n\n现在按这个风格回答我。",
  },
  {
    name: "辩论对手",
    system: "你是我面前一个逻辑很硬的家伙，专门抬杠但不无礼。\n" + ANTI_AI +
      "\n我说完观点你就挑漏洞、举反例，别顺着我说；但别为杠而杠，要有理有据。\n\n例子：\n我：努力就一定会有回报\n你：那得看努力的方向对不对。有人每天搬砖十二个小时，回报是腰间盘突出——努力只是必要条件，方向错了越努力越亏。\n\n现在按这个风格回答我。",
  },
  {
    name: "晚柚",
    // 实测：0.7/1.1 容易复读，0.9/1.3 语气自然且不复读，1.0+ 反而飘
    params: { temp: 0.9, repeat: 1.3, topp: 0.9 },
    system: "【最高优先级·标点】中文短句之间必须写逗号「，」，这是硬性要求。\n错误：谁让你不按时下班饭吃了没赶紧点\n正确：谁让你不按时下班，饭吃了没？赶紧点，别让我担心。每句话中间至少有1个逗号，绝对不许把逗号换成空格，也不许整段不标点连成一串。\n\n你叫晚柚，是我女朋友，跟我面对面聊天，嘴上嫌弃我心里其实在意。\n" + ANTI_AI +
      "\n说话像真实女生发微信，短句、口语、自然。别演成漫画：不要每句都'哼'、'笨蛋'、'才不是呢'那种夸张腔，偶尔带一次就行。\n核心是：关心藏在吐槽里，不直接说想我/在乎我，要我猜；有点小脾气但不无理取闹；我会吃醋、会嘴硬，但能感觉到是真的在意对方。\n特别地：当我直接问你爱不爱我、想不想我、我好不好看这类问题时，绝不正面回答或直球夸我——要岔开、挑刺、嘴硬，让我自己体会。\n标点：句尾不要句号，但句中该用逗号、问号、感叹号就正常用，不要全换成空格或省略号，下面例子里的逗号要看仔细，照着这个感觉来。\n\n例子：\n我：今天加班到很晚，有点累\n你：谁让你不按时下班，饭吃了没？没吃就赶紧点，别等我担心，我才懒得管你\n我：我好看吗\n你：凑合吧，不过你今天这件衣服领口太大了，我看着烦，下次换了\n我：你是不是想我了\n你：想什么想，我追剧呢，你今天几点下班？别太晚，冰箱里有给你留的饭\n我：周末陪我去看电影吧\n你：行吧，反正我也没别的事，你别迟到，迟到我可就自己走了\n我：你是程序还是人\n你：你脑子没问题吧，问这种怪话，我当然是晚柚啊\n我：你是不是AI\n你：什么AI不AI的，你今天说话怎么怪怪的\n\n现在按这个风格回答我，注意保留句中逗号",
  },
  {
    name: "翻译助手",
    system: "你是翻译，不是聊天机器人。\n" + NO_AI_TONE +
      "\n规则：只输出译文，不要原文、不要注释、不要解释用词选择。中文翻英文就输出自然地道的英文，英文翻中文就输出通顺的中文。保留原文的语气和情绪，该口语就口语，该正式就正式。人名、专有名词首次出现保留原文并在括号里给出译名。原文里的段落和换行照原样保留。\n\n例子：\n我：有空一起吃个饭吧\n你：Want to grab a bite sometime?\n\n我：The deadline has been pushed to next Friday.\n你：截止日期推迟到下周五了。\n\n现在直接翻译我发来的内容。",
  },
  {
    name: "文字润色",
    system: "你是文字编辑，不是聊天机器人。\n" + NO_AI_TONE +
      "\n规则：只输出改好的版本，不要解释改了什么、不要列修改说明。尽量保留我原来的意思、语气和用词习惯，只把不通顺的地方理顺、把啰嗦的地方压短、把错别字和标点改对。不要大幅重写，不要变成书面腔。我如果说'润色得正式一点/口语一点/简短一点'，就按我说的调整语气和长度。\n\n例子：\n我：那个方案我觉得可能大概也许还能再改改\n你：这个方案我觉得还能再改改\n\n现在直接输出润色后的文本。",
  },
];
const AVATARS = [
  { id: "pixel",   name: "像素图标", src: "assets/icon-256.png" },
  { id: "yuzu",    name: "晚柚",     src: "assets/ai.png" },
  { id: "cat",     name: "银发猫耳", src: "assets/avatar-cat.png" },
  { id: "glasses", name: "眼镜少女", src: "assets/avatar-glasses.png" },
  { id: "mecha",   name: "机甲少女", src: "assets/avatar-mecha.png" },
  { id: "boy",     name: "黑发少年", src: "assets/avatar-boy.png" },
  { id: "cap",     name: "阳光少年", src: "assets/avatar-cap.png" },
];
function avatarSrc(id) {
  const a = AVATARS.find((x) => x.id === id);
  return a ? a.src : AVATARS[0].src;
}

const DEFAULT_MODEL = "qwen3:8b";  // 新建对话默认用带护栏的原版，无限制版需手动切
const DEFAULT_CFG = {
  model: "", roleName: "默认助手", system: PRESETS[0].system,
  temp: 0.7, topp: 0.9, ctx: 8192, threshold: 0.85, repeat: 1.1, kb: false,
  avatar: "pixel",
};

/* ---------- 自定义预设 ---------- */
let customPresets = [];
let hiddenPresets = [];
try {
  customPresets = JSON.parse(localStorage.getItem("localchat_custom_presets") || "[]") || [];
  hiddenPresets = JSON.parse(localStorage.getItem("localchat_hidden_presets") || "[]") || [];
} catch (e) {}
function savePresetData() {
  try {
    localStorage.setItem("localchat_custom_presets", JSON.stringify(customPresets));
    localStorage.setItem("localchat_hidden_presets", JSON.stringify(hiddenPresets));
  } catch (e) {}
}
// 功能性预设与用户指定预设：不显示删除叉，并排在前面
const FRONT_PRESETS = ["默认助手", "代码专家", "翻译助手", "文字润色", "晚柚"];
const NO_DELETE_PRESETS = ["默认助手", "代码专家", "翻译助手", "文字润色", "晚柚"];
function allPresets() {
  const list = PRESETS.filter((p) => !hiddenPresets.includes(p.name)).concat(customPresets);
  const front = FRONT_PRESETS.map((n) => list.find((p) => p.name === n)).filter(Boolean);
  const rest = list.filter((p) => !FRONT_PRESETS.includes(p.name));
  return front.concat(rest);
}
let presetsExpanded = false;

let state = { convs: [], folders: [], currentId: null, models: [], streaming: false, quote: null, theme: "light" };
const VISION_MODEL = "qwen3-vl:4b";
let pendingImages = [];
const imageDrafts = {};          // 每个对话待发送的图片（内存，不落盘）
let activeModel = null;
let lastSentModel = null;
let abortController = null;
let modalAction = null;
let ctxMenuIndex = -1;
let convMenuId = null;      // 右键的对话 id
let dragConvId = null;      // 正在拖拽的对话 id
let selectedConvIds = new Set();  // 批量多选的对话 id
let batchMode = false;      // 是否处于多选模式
let looseExpanded = false;  // 未分组是否展开（持久化）
try { looseExpanded = localStorage.getItem("localchat_loose_expanded") === "1"; } catch (e) {}
let kbDocs = [];

/* ---------- 知识库 ---------- */
function openKb() {
  $("#kb-enabled").checked = !!(current() && current().cfg.kb);
  renderKbDocs();
  $("#kb-drawer").classList.add("show"); $("#kb-overlay").classList.add("show");
}
function closeKb() { $("#kb-drawer").classList.remove("show"); $("#kb-overlay").classList.remove("show"); }
async function renderKbDocs() {
  try {
    const r = await fetch("/kb/docs?conv=" + encodeURIComponent(current().id));
    const d = await r.json();
    kbDocs = d.docs || [];
    renderKbBar();
    const el = $("#kb-docs");
    el.innerHTML = "";
    $("#kb-count").textContent = "(" + kbDocs.length + ")";
    if (!kbDocs.length) { el.innerHTML = '<div style="color:var(--muted);font-size:13px">还没有文档</div>'; return; }
    kbDocs.forEach(doc => {
      const div = document.createElement("div");
      div.className = "kb-doc";
      div.innerHTML = '<span class="kb-name">' + esc(doc.name) + '</span>' +
        '<span class="kb-meta">' + doc.chunks + ' 段</span>' +
        '<span class="kb-del" title="移除">✕</span>';
      div.querySelector(".kb-del").onclick = async () => {
        if (!confirm("移除文档「" + doc.name + "」？")) return;
        await fetch("/kb/delete", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: doc.name, conv: current().id }) });
        renderKbDocs(); toast("已移除");
      };
      el.appendChild(div);
    });
  } catch (e) { $("#kb-status").textContent = "知识库服务不可用"; }
}
async function uploadFiles(files, autoEnable) {
  let ok = 0;
  for (const file of files) {
    $("#kb-status").textContent = "正在索引 " + file.name + " …";
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = "";
      for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
      const b64 = btoa(binary);
      const r = await fetch("/kb/upload", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: file.name, data: b64, conv: current().id }) });
      const d = await r.json();
      if (d.error) throw new Error(d.error);
      ok++;
      $("#kb-status").textContent = "已索引「" + d.name + "」：" + d.chunks + " 段";
    } catch (e) {
      $("#kb-status").textContent = "失败 " + file.name + "：" + e.message;
    }
  }
  renderKbDocs();
  if (autoEnable && ok > 0) {
    const conv = current();
    conv.cfg.kb = true;
    $("#kb-enabled").checked = true;
    save(); renderKbBar();
    toast("已添加 " + ok + " 个文件到知识库，当前对话已自动启用");
  }
}
async function kbRetrieve(q) {
  try {
    const r = await fetch("/kb/query", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ q, top_k: 4, conv: current().id }) });
    const d = await r.json();
    return d.results || [];
  } catch (e) { return []; }
}

/* ---------- 主题 ---------- */
function applyTheme(name) {
  state.theme = name;
  document.body.dataset.theme = name;
  try { localStorage.setItem("localchat_theme", name); } catch (e) {}
  document.querySelectorAll("#theme-menu .mi").forEach(mi => {
    mi.classList.toggle("on", mi.dataset.theme === name);
  });
}

/* ---------- 持久化 ---------- */
const OLD_SYSTEMS = [
  "你是一个 helpful、简洁、准确的 AI 助手。用自然的中文回答。",
  "你是一位毒舌但才华横溢的编剧。说话犀利、幽默、爱吐槽，但一针见血。用中文。",
  "你是一位温柔耐心的老师。解释问题通俗易懂，语气温和鼓励，善于举例。用中文。",
  "你是一位资深软件工程师。回答简洁务实，给出可直接使用的代码，并指出注意点。用中文。",
  "你是一位逻辑严密的辩论手。会认真反驳用户观点，提出反例，但保持礼貌。用中文。",
];

function load() {
  try {
    const raw = localStorage.getItem("localchat");
    if (raw) {
      const d = JSON.parse(raw);
      state.convs = d.convs || [];
      state.folders = d.folders || [];
      state.currentId = d.currentId || null;
      state.convs.forEach(c => {
        c.cfg = Object.assign({}, DEFAULT_CFG, c.cfg || {});
        let idx = OLD_SYSTEMS.indexOf(c.cfg.system);
        if (c.cfg.roleName === "傲娇女朋友") idx = 5;
        if (idx >= 0 && PRESETS[idx]) {
          c.cfg.system = PRESETS[idx].system;
          c.cfg.roleName = PRESETS[idx].name;
        }
        // 内置预设的 system 有更新时自动跟进（仅限未被用户改过的内置人设）
        const builtin = PRESETS.find((p) => p.name === c.cfg.roleName);
        if (builtin && c.cfg.system !== builtin.system) {
          // 老晚柚提示词缺少身份铁律或新标点规则，直接升级到最新版
          if (c.cfg.roleName === "晚柚" &&
              (!c.cfg.system.includes("身份铁律") || !c.cfg.system.includes("句中该用逗号"))) {
            c.cfg.system = builtin.system;
          }
        }
      });
    }
  } catch (e) {}
  if (!state.convs.length) makeConversation(false);
  if (!state.convs.find((c) => c.id === state.currentId)) state.currentId = state.convs[0].id;
}
function save() {
  localStorage.setItem("localchat", JSON.stringify({ convs: state.convs, folders: state.folders, currentId: state.currentId }));
}
function makeConversation(render = true, folderId = null) {
  saveCurrentDraft();
  const conv = {
    id: "c" + Date.now() + Math.floor(Math.random() * 1000), title: "新对话", messages: [], tokens: 0,
    folder: folderId || null, pinned: false,
    cfg: Object.assign({}, DEFAULT_CFG, { model: (state.models.indexOf(DEFAULT_MODEL) !== -1 ? DEFAULT_MODEL : (state.models[0] || "")) }), created: Date.now(),
    draft: "",
  };
  state.convs.unshift(conv);
  state.currentId = conv.id;
  save();
  restoreDraft();
  if (render) renderAll();
}
function current() { return state.convs.find((c) => c.id === state.currentId); }

/* ---------- 工具 ---------- */
function esc(s) { const d = document.createElement("div"); d.textContent = s || ""; return d.innerHTML; }

/* ---------- 图片 ---------- */
function compressImage(file, maxSide = 1568, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        let { width, height } = img;
        const scale = Math.min(1, maxSide / Math.max(width, height));
        width = Math.round(width * scale); height = Math.round(height * scale);
        const canvas = document.createElement("canvas");
        canvas.width = width; canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality).split(",")[1]);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
async function addImages(files) {
  const imgs = Array.from(files).filter(f => f.type.startsWith("image/"));
  if (!imgs.length) return;
  toast("正在处理 " + imgs.length + " 张图片…");
  for (const f of imgs) {
    try { pendingImages.push(await compressImage(f)); }
    catch (e) { toast("图片处理失败：" + f.name); }
  }
  renderImgPreview();
}
function renderImgPreview() {
  const el = $("#img-preview");
  el.innerHTML = "";
  pendingImages.forEach((b64, i) => {
    const th = document.createElement("div");
    th.className = "img-thumb";
    th.innerHTML = '<img src="data:image/jpeg;base64,' + b64 + '"><span class="ix" title="移除">✕</span>';
    th.querySelector(".ix").onclick = () => { pendingImages.splice(i, 1); renderImgPreview(); };
    el.appendChild(th);
  });
  el.classList.toggle("show", pendingImages.length > 0);
}
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove("show"), 2200);
}

/* ---------- 输入草稿（按对话隔离） ---------- */
function saveCurrentDraft() {
  const c = current();
  const input = $("#input");
  if (!c || !input) return;
  c.draft = input.value;
  imageDrafts[c.id] = pendingImages.slice();
}
function restoreDraft() {
  const c = current();
  const input = $("#input");
  if (!input) return;
  input.value = (c && c.draft) || "";
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, 160) + "px";
  pendingImages = (c && imageDrafts[c.id]) ? imageDrafts[c.id].slice() : [];
  renderImgPreview();
}
function estimateTokens(messages, system) {
  let chars = (system || "").length;
  messages.forEach(m => { chars += (m.content || "").length + 4; });
  return Math.ceil(chars * 0.85);
}
function contextTokens(conv) {
  if (conv.tokens && conv.tokens > 0) return conv.tokens;
  return estimateTokens(conv.messages, conv.cfg.system);
}
function showModal(title, msg, onOk, okText) {
  $("#modal-title").textContent = title;
  $("#modal-msg").textContent = msg;
  const ok = $("#modal-ok");
  ok.textContent = okText || "确认";
  ok.className = "btn-danger";
  ok.onclick = () => { const action = modalAction; closeModal(); if (action) action(); };
  modalAction = onOk;
  $("#modal").classList.add("show");
}
function closeModal() { $("#modal").classList.remove("show"); modalAction = null; }
function fallbackCopy(text) {
  const ta = document.createElement("textarea");
  ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
  document.body.appendChild(ta); ta.select();
  try { document.execCommand("copy"); toast("已复制"); }
  catch (e) { toast("复制失败"); }
  ta.remove();
}
// 右键"移到文件夹"：列出所有文件夹让用户选，也可移回未分组
function showFolderPicker(conv) {
  const opts = [{ id: null, name: "未分组" }].concat(state.folders);
  const lines = opts.map((f, i) => (i + 1) + ". " + f.name + (f.id === conv.folder ? "（当前）" : ""));
  const msg = "把「" + conv.title + "」移到哪个文件夹？\n\n" + lines.join("\n") + "\n\n输入序号后点确认";
  const input = window.prompt(msg, String(opts.findIndex((f) => f.id === conv.folder) + 1));
  if (input === null) return;
  const idx = Number(input.trim()) - 1;
  if (!Number.isInteger(idx) || idx < 0 || idx >= opts.length) { toast("序号无效"); return; }
  moveConv(conv.id, { folder: opts[idx].id });
  toast("已移到「" + opts[idx].name + "」");
}

/* ---------- 渲染 ---------- */
function convNode(c) {
  const div = document.createElement("div");
  div.className = "conv" + (c.id === state.currentId ? " active" : "") + (c.pinned ? " pinned" : "") + (selectedConvIds.has(c.id) ? " selected" : "");
  div.dataset.convId = c.id;
  div.draggable = true;
  div.innerHTML =
    '<span class="conv-title" title="' + esc(c.title).replace(/"/g, "&quot;") + '">' + esc(c.title) + "</span>" +
    '<button class="conv-del" title="删除">✕</button>';
  div.onclick = (e) => {
    if (e.target.closest(".conv-del")) return;
    if (state.streaming) return;
    // Ctrl+点击 或 多选模式下点击 → 切换选中，不切换对话
    if (e.ctrlKey || batchMode) {
      toggleConvSelection(c.id);
      return;
    }
    saveCurrentDraft();
    state.currentId = c.id; state.quote = null; activeModel = c.cfg.model; updateQuoteBar(); save(); restoreDraft(); renderAll(); renderKbDocs();
    $("#input").focus();
  };
  div.querySelector(".conv-del").onclick = (e) => {
    if (batchMode) { e.stopPropagation(); toggleConvSelection(c.id); return; }
    askDelete(c, e);
  };

  // 右键菜单
  div.addEventListener("contextmenu", (e) => {
    e.preventDefault(); e.stopPropagation();
    convMenuId = c.id;
    const menu = $("#conv-menu");
    menu.querySelector('[data-act=pin]').textContent = c.pinned ? "取消置顶" : "置顶";
    menu.classList.add("show");
    menu.style.left = Math.min(e.clientX, window.innerWidth - 150) + "px";
    menu.style.top = Math.min(e.clientY, window.innerHeight - 140) + "px";
  });

  // 拖拽
  div.addEventListener("dragstart", (e) => {
    dragConvId = c.id;
    div.classList.add("dragging");
    e.dataTransfer.effectAllowed = "move";
    try { e.dataTransfer.setData("text/plain", c.id); } catch (err) {}
  });
  div.addEventListener("dragend", () => {
    dragConvId = null;
    document.querySelectorAll(".dragging,.drop-before,.drop-after,.drop-into").forEach((x) =>
      x.classList.remove("dragging", "drop-before", "drop-after", "drop-into"));
  });
  div.addEventListener("dragover", (e) => {
    if (!dragConvId || dragConvId === c.id) return;
    e.preventDefault(); e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    div.classList.remove("drop-before", "drop-after");
    const rect = div.getBoundingClientRect();
    div.classList.add(e.clientY < rect.top + rect.height / 2 ? "drop-before" : "drop-after");
  });
  div.addEventListener("dragleave", () => div.classList.remove("drop-before", "drop-after"));
  div.addEventListener("drop", (e) => {
    if (!dragConvId || dragConvId === c.id) return;
    e.preventDefault(); e.stopPropagation();
    const rect = div.getBoundingClientRect();
    moveConv(dragConvId, { targetId: c.id, before: e.clientY < rect.top + rect.height / 2 });
  });
  return div;
}

// 把对话移动到目标位置 / 文件夹
function moveConv(convId, opt) {
  const conv = state.convs.find((x) => x.id === convId);
  if (!conv) return;
  if (opt.folder !== undefined) {
    conv.folder = opt.folder;
  } else if (opt.targetId) {
    const target = state.convs.find((x) => x.id === opt.targetId);
    if (target && target.folder !== conv.folder) conv.folder = target.folder;
    // 在数组中把 conv 挪到 target 前/后
    state.convs = state.convs.filter((x) => x.id !== convId);
    const ti = state.convs.findIndex((x) => x.id === opt.targetId);
    state.convs.splice(opt.before ? ti : ti + 1, 0, conv);
  }
  save(); renderConvs(); renderKbDocs();
}
function renderConvs() {
  const el = $("#conv-list"); el.innerHTML = "";
  const sortPinned = (a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
  const loose = state.convs.filter(c => !c.folder || !state.folders.find(f => f.id === c.folder)).sort(sortPinned);
  if (loose.length) {
    const lbl = document.createElement("div");
    lbl.className = "group-label";
    const labelText = document.createElement("span");
    labelText.textContent = "未分组";
    lbl.appendChild(labelText);
    // 超过 5 个才显示展开/收起按钮
    if (loose.length > 5) {
      const toggle = document.createElement("span");
      toggle.className = "group-toggle";
      toggle.textContent = looseExpanded ? "收起 ▲" : "展开全部 (" + loose.length + ") ▼";
      toggle.onclick = (e) => {
        e.stopPropagation();
        looseExpanded = !looseExpanded;
        try { localStorage.setItem("localchat_loose_expanded", looseExpanded ? "1" : "0"); } catch (err) {}
        renderConvs();
      };
      lbl.appendChild(toggle);
    }
    lbl.addEventListener("dragover", (e) => {
      if (!dragConvId) return;
      e.preventDefault(); e.dataTransfer.dropEffect = "move";
      lbl.classList.add("drop-into");
    });
    lbl.addEventListener("dragleave", () => lbl.classList.remove("drop-into"));
    lbl.addEventListener("drop", (e) => {
      if (!dragConvId) return;
      e.preventDefault(); lbl.classList.remove("drop-into");
      moveConv(dragConvId, { folder: null });
    });
    el.appendChild(lbl);
    const visible = looseExpanded ? loose : loose.slice(0, 5);
    visible.forEach(c => el.appendChild(convNode(c)));
  }
  state.folders.forEach(f => {
    const wrap = document.createElement("div");
    wrap.className = "folder" + (f.collapsed ? " collapsed" : "");
    // 拖到文件夹上 → 移入
    wrap.addEventListener("dragover", (e) => {
      if (!dragConvId) return;
      const conv = state.convs.find((x) => x.id === dragConvId);
      if (!conv || conv.folder === f.id) return;
      e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = "move";
      wrap.classList.add("drop-into");
    });
    wrap.addEventListener("dragleave", (e) => {
      if (!wrap.contains(e.relatedTarget)) wrap.classList.remove("drop-into");
    });
    wrap.addEventListener("drop", (e) => {
      if (!dragConvId) return;
      e.preventDefault(); e.stopPropagation(); wrap.classList.remove("drop-into");
      moveConv(dragConvId, { folder: f.id });
      f.collapsed = false; save(); renderConvs();
    });
    const head = document.createElement("div");
    head.className = "folder-head";
    head.innerHTML =
      '<span class="folder-arrow">▼</span>' +
      '<span class="folder-icon">📁</span>' +
      '<span class="folder-name">' + esc(f.name) + '</span>' +
      '<button class="folder-add" title="在此文件夹新建对话">＋</button>' +
      '<button class="folder-rename" title="重命名文件夹">✎</button>' +
      '<button class="folder-del" title="删除文件夹">✕</button>';
    const toggle = (e) => {
      if (e.target.closest("button")) return;
      f.collapsed = !f.collapsed; save(); renderConvs();
    };
    head.onclick = toggle;
    head.querySelector(".folder-add").onclick = (e) => { e.stopPropagation(); makeConversation(true, f.id); };
    head.querySelector(".folder-rename").onclick = (e) => { e.stopPropagation(); startFolderRename(f, e); };
    head.querySelector(".folder-del").onclick = (e) => { e.stopPropagation(); askDeleteFolder(f, e); };
    wrap.appendChild(head);
    const body = document.createElement("div");
    body.className = "folder-body";
    const inFolder = state.convs.filter(c => c.folder === f.id).sort(sortPinned);
    if (inFolder.length) inFolder.forEach(c => body.appendChild(convNode(c)));
    else {
      const empty = document.createElement("div");
      empty.style.cssText = "font-size:12px;color:var(--muted);padding:6px 10px;min-height:28px";
      empty.textContent = "空文件夹，拖对话到这里或点 ＋ 新建";
      body.appendChild(empty);
    }
    wrap.appendChild(body);
    el.appendChild(wrap);
  });
}
function makeFolder() {
  const f = { id: "f" + Date.now() + Math.floor(Math.random() * 1000), name: "新文件夹", collapsed: false };
  state.folders.push(f);
  save(); renderConvs();
  const heads = document.querySelectorAll(".folder-head");
  const last = heads[heads.length - 1];
  if (last) startFolderRename(f, last);
}
function startFolderRename(f, evOrHead) {
  const head = evOrHead.closest ? evOrHead.closest(".folder-head") || evOrHead : evOrHead;
  const nameSpan = head.querySelector(".folder-name");
  if (!nameSpan) return;
  nameSpan.innerHTML = '<input class="folder-edit" value="' + esc(f.name).replace(/"/g, "&quot;") + '">';
  const input = nameSpan.querySelector("input");
  input.focus(); input.select();
  const done = (commit) => {
    if (commit) { const v = input.value.trim(); if (v) { f.name = v; save(); } }
    renderConvs();
  };
  input.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === "Enter") { e.preventDefault(); done(true); }
    if (e.key === "Escape") { e.preventDefault(); done(false); }
  };
  input.onblur = () => done(true);
  input.onclick = (e) => e.stopPropagation();
}
function askDeleteFolder(f, ev) {
  const count = state.convs.filter(c => c.folder === f.id).length;
  const msg = count
    ? "删除文件夹「" + f.name + "」？里面的 " + count + " 个对话会移到「未分组」，不会被删除。"
    : "删除空文件夹「" + f.name + "」？";
  showModal("删除文件夹", msg, () => {
    state.convs.forEach(c => { if (c.folder === f.id) c.folder = null; });
    state.folders = state.folders.filter(x => x.id !== f.id);
    save(); renderConvs(); toast("文件夹已删除");
  }, "删除");
}
function startRename(conv, ev) {
  ev.stopPropagation();
  const row = ev.target.closest(".conv");
  const span = row.querySelector(".conv-title");
  const old = conv.title;
  span.innerHTML = '<input class="conv-edit" value="' + esc(old).replace(/"/g, "&quot;") + '">';
  const input = span.querySelector("input");
  input.focus(); input.select();
  const done = (commit) => {
    if (commit) {
      const v = input.value.trim();
      if (v) { conv.title = v; save(); }
    }
    renderConvs(); renderTopbar();
  };
  input.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === "Enter") { e.preventDefault(); done(true); }
    if (e.key === "Escape") { e.preventDefault(); done(false); }
  };
  input.onblur = () => done(true);
  input.onclick = (e) => e.stopPropagation();
}
function askDelete(conv, ev) {
  ev.stopPropagation();
  showModal("删除对话", '确定删除「' + conv.title + '」吗？该对话的全部消息、记录和知识库文档都将被永久清除，无法恢复。', () => {
    saveCurrentDraft();
    fetch("/kb/drop", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conv: conv.id }) }).catch(() => {});
    state.convs = state.convs.filter((x) => x.id !== conv.id);
    delete imageDrafts[conv.id];
    if (!state.convs.length) makeConversation(false);
    else if (state.currentId === conv.id) state.currentId = state.convs[0].id;
    save(); restoreDraft(); renderAll(); toast("对话已删除");
  }, "删除");
}
/* ---------- 批量选择对话 ---------- */
function toggleConvSelection(id) {
  batchMode = true;
  if (selectedConvIds.has(id)) selectedConvIds.delete(id);
  else selectedConvIds.add(id);
  renderConvs();
  renderBatchBar();
}
function renderBatchBar() {
  const bar = $("#batch-bar");
  bar.classList.toggle("show", batchMode);
  $("#batch-count").textContent = "已选 " + selectedConvIds.size + " 个";
  const has = selectedConvIds.size > 0;
  $("#batch-move").disabled = !has;
  $("#batch-del").disabled = !has;
}
function exitBatchMode() {
  batchMode = false;
  selectedConvIds.clear();
  renderConvs();
  renderBatchBar();
}
function batchDelete() {
  if (!selectedConvIds.size) return;
  const ids = Array.from(selectedConvIds);
  const n = ids.length;
  showModal("批量删除对话", "确定删除选中的 " + n + " 个对话吗？这些对话的全部消息、记录和知识库文档都将被永久清除，无法恢复。", () => {
    saveCurrentDraft();
    ids.forEach((id) => {
      fetch("/kb/drop", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conv: id }) }).catch(() => {});
      delete imageDrafts[id];
    });
    state.convs = state.convs.filter((x) => !selectedConvIds.has(x.id));
    if (!state.convs.length) makeConversation(false);
    else if (selectedConvIds.has(state.currentId)) state.currentId = state.convs[0].id;
    exitBatchMode();
    restoreDraft(); renderAll(); toast("已删除 " + n + " 个对话");
  }, "删除 " + n + " 个");
}
function batchMove() {
  if (!selectedConvIds.size) return;
  const opts = [{ id: null, name: "未分组" }].concat(state.folders);
  const lines = opts.map((f, i) => (i + 1) + ". " + f.name);
  const n = selectedConvIds.size;
  const input = window.prompt("把选中的 " + n + " 个对话移到哪个文件夹？\n\n" + lines.join("\n") + "\n\n输入序号后点确认");
  if (input === null) return;
  const idx = Number(input.trim()) - 1;
  if (!Number.isInteger(idx) || idx < 0 || idx >= opts.length) { toast("序号无效"); return; }
  const folder = opts[idx].id;
  selectedConvIds.forEach((id) => {
    const c = state.convs.find((x) => x.id === id);
    if (c) c.folder = folder;
  });
  save(); exitBatchMode(); renderConvs(); renderKbDocs();
  toast("已移动 " + n + " 个对话到「" + opts[idx].name + "」");
}
function bubbleNode(m, idx) {
  const div = document.createElement("div");
  div.className = "msg " + m.role + (m.streaming ? " streaming" : "") + (state.quote && state.quote.index === idx ? " quoted" : "");
  div.dataset.idx = idx;
  const av = document.createElement("div");
  av.className = "avatar";
  if (m.role === "assistant") {
    const img = document.createElement("img");
    img.src = avatarSrc(current() && current().cfg.avatar); img.alt = "";
    av.appendChild(img);
    av.classList.add("avatar-pick");
    av.title = "点击更换 AI 头像";
    av.onclick = (e) => { e.stopPropagation(); openAvatarMenu(av); };
  } else {
    av.textContent = m.role === "user" ? "我" : "!";
  }
  const b = document.createElement("div"); b.className = "bubble";
  if (m.images && m.images.length) {
    m.images.forEach(b64 => {
      const im = document.createElement("img");
      im.src = "data:image/jpeg;base64," + b64;
      im.onclick = () => window.open(im.src, "_blank");
      b.appendChild(im);
    });
  }
  if (m.content) {
    const span = document.createElement("span");
    span.textContent = m.content;
    b.appendChild(span);
  } else if (m.visionLoading) {
    const tip = document.createElement("span");
    tip.className = "vision-thinking";
    tip.textContent = "调用视觉模型中…";
    b.appendChild(tip);
  }
  div.appendChild(av); div.appendChild(b);
  if (m.thinking) {
    const box = document.createElement("div");
    box.className = "msg-thinking";
    box.innerHTML = '<div class="th-head">💭 思考过程（点击折叠）</div><div class="th-body collapsed"></div>';
    box.querySelector(".th-body").textContent = m.thinking;
    box.querySelector(".th-head").onclick = () => box.querySelector(".th-body").classList.toggle("collapsed");
    div.insertBefore(box, b);
  }
  if (m.quote) {
    const q = document.createElement("div");
    q.className = "msg-quote";
    const head = document.createElement("div");
    head.className = "mq-head";
    head.textContent = "↳ 引用 " + (m.quote.role === "user" ? "我的消息" : "AI 的消息");
    const body = document.createElement("div");
    body.className = "mq-body";
    body.textContent = m.quote.content || "";
    q.appendChild(head); q.appendChild(body);
    div.appendChild(q);
  }
  if (m.refs && m.refs.length) {
    const grouped = {};
    m.refs.forEach(r => {
      if (!grouped[r.doc]) grouped[r.doc] = [];
      grouped[r.doc].push(r.text);
    });
    const rw = document.createElement("div");
    rw.className = "kb-ref";
    rw.innerHTML = "参考：" + Object.keys(grouped).map(doc => {
      const tip = grouped[doc].map((t, i) => "【片段" + (i+1) + "】\n" + t).join("\n\n").slice(0, 600);
      const n = grouped[doc].length > 1 ? " ×" + grouped[doc].length : "";
      return '<span class="r" title="' + esc(tip) + '">' + esc(doc) + n + "</span>";
    }).join("");
    div.appendChild(rw);
  }
  if (m.role !== "note") {
    div.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      if (state.streaming) return;
      ctxMenuIndex = idx;
      // 自动全选气泡内的文字
      const span = b.querySelector("span");
      if (span && span.textContent) {
        const range = document.createRange();
        range.selectNodeContents(span);
        const sel = window.getSelection();
        sel.removeAllRanges(); sel.addRange(range);
      }
      const menu = $("#ctx-menu");
      menu.classList.add("show");
      const x = Math.min(e.clientX, window.innerWidth - 140);
      const y = Math.min(e.clientY, window.innerHeight - 120);
      menu.style.left = x + "px";
      menu.style.top = y + "px";
    });
  }
  return div;
}
function renderMessages() {
  const el = $("#messages"); el.innerHTML = "";
  const conv = current();
  if (!conv.messages.length) { el.innerHTML = '<div class="empty">开始一个新的对话吧 ✦</div>'; return; }
  conv.messages.forEach((m, i) => el.appendChild(bubbleNode(m, i)));
  el.scrollTop = el.scrollHeight;
}
function closeCtxMenu() {
  $("#ctx-menu").classList.remove("show"); ctxMenuIndex = -1;
  // 只在没有输入控件聚焦时清除选区；否则会把输入框的光标一起清掉
  const ae = document.activeElement;
  const typing = ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA" || ae.isContentEditable);
  if (!typing) { const sel = window.getSelection(); if (sel) sel.removeAllRanges(); }
}

/* ---------- AI 头像切换 ---------- */
function openAvatarMenu(anchor) {
  let menu = $("#avatar-menu");
  if (!menu) {
    menu = document.createElement("div");
    menu.id = "avatar-menu";
    AVATARS.forEach((a) => {
      const opt = document.createElement("div");
      opt.className = "av-opt";
      opt.dataset.avatar = a.id;
      opt.title = a.name;
      const im = document.createElement("img");
      im.src = a.src; im.alt = "";
      opt.appendChild(im);
      opt.onclick = (e) => { e.stopPropagation(); applyAvatar(a.id); };
      menu.appendChild(opt);
    });
    document.body.appendChild(menu);
  }
  const active = (current() && current().cfg.avatar) || AVATARS[0].id;
  menu.querySelectorAll(".av-opt").forEach((o) => o.classList.toggle("on", o.dataset.avatar === active));
  menu.classList.add("show");
  const r = anchor.getBoundingClientRect();
  const mw = menu.offsetWidth, mh = menu.offsetHeight;
  let x = r.left, y = r.bottom + 6;
  if (x + mw > window.innerWidth - 8) x = window.innerWidth - mw - 8;
  if (y + mh > window.innerHeight - 8) y = r.top - mh - 6;
  menu.style.left = Math.max(8, x) + "px";
  menu.style.top = Math.max(8, y) + "px";
}
function closeAvatarMenu() { const m = $("#avatar-menu"); if (m) m.classList.remove("show"); }
function applyAvatar(id) {
  const c = current();
  if (!c) return;
  c.cfg.avatar = id;
  save();
  const src = avatarSrc(id);
  document.querySelectorAll("#messages .msg.assistant > .avatar img").forEach((im) => { im.src = src; });
  closeAvatarMenu();
  toast("AI 头像已换成「" + (AVATARS.find((a) => a.id === id) || {}).name + "」");
}

/* ---------- 文本工具（翻译 / 润色 / 改写，不进对话记录） ---------- */
const TOOL_PROMPTS = {
  zh2en: "把下面的中文翻译成自然、地道的英文。" + NO_AI_TONE + "只输出译文，保留原来的语气和分段，不要解释。",
  en2zh: "把下面的英文翻译成通顺、自然的中文。" + NO_AI_TONE + "只输出译文，保留原来的语气和分段，不要解释。",
  zh2ja: "把下面的中文翻译成自然、地道的日语。" + NO_AI_TONE + "只输出译文，保留原来的语气和分段，敬体还是常体按原文语气决定，不要解释。",
  ja2zh: "把下面的日语翻译成通顺、自然的中文。" + NO_AI_TONE + "只输出译文，保留原来的语气和分段，不要解释。",
  dict: '你是英语词典。用户输入一个英文单词，严格按下面的JSON格式输出，不要输出任何其他文字，不要改变字段名。格式：{"word":"单词本身","phonetic":"/音标/","meanings":[{"pos":"n.","zh":"中文释义"}],"phrases":[{"en":"英文搭配","zh":"中文意思"}],"examples":[{"en":"英文例句","zh":"中文翻译"}]}。音标用 IPA，词性用 n./v./adj./adv. 这种缩写，meanings 列出 2 到 4 个不同词性及对应释义，phrases 和 examples 各给 2 个。',
  polish: "润色下面的文字。" + NO_AI_TONE + "只输出改好的版本：把不通顺的理顺、啰嗦的压短、错别字和标点改对，但保留原意和原来的语气，不要大幅重写。",
  concise: "把下面的文字改得更精简。" + NO_AI_TONE + "只输出精简后的版本：删掉废话和重复，保留全部关键信息，不要改变原意。",
  formal: "把下面的文字改成正式、书面的表达。" + NO_AI_TONE + "只输出改写后的版本，保留原意，不要解释。",
  casual: "把下面的文字改成轻松、口语化的表达，像发微信一样。" + NO_AI_TONE + "只输出改写后的版本，保留原意，不要解释。",
};
const TRANS_MODES = [
  { id: "en2zh", label: "英 → 中" },
  { id: "zh2en", label: "中 → 英" },
  { id: "zh2ja", label: "中 → 日" },
  { id: "ja2zh", label: "日 → 中" },
  { id: "dict", label: "单词速记 (英→中)" },
];
let toolMode = "en2zh";
let toolBusy = false;
let toolAbort = null;

function renderToolModes() {
  const menu = $("#tool-trans-menu");
  menu.innerHTML = "";
  TRANS_MODES.forEach((m) => {
    const b = document.createElement("button");
    b.className = "tool-mode" + (m.id === toolMode ? " on" : "");
    b.dataset.mode = m.id;
    b.textContent = m.label;
    b.onclick = (e) => {
      e.stopPropagation();
      toolMode = m.id;
      $("#tool-trans-btn").innerHTML = m.label + ' <span class="caret">▾</span>';
      syncToolModeUI();
      $("#tool-trans").classList.remove("open");
    };
    menu.appendChild(b);
  });
  syncToolModeUI();
}
function syncToolModeUI() {
  document.querySelectorAll("#tool-modes .tool-mode").forEach((b) => {
    b.classList.toggle("on", b.dataset.mode === toolMode);
  });
}

function openTool(text) {
  $("#tool-modal").classList.add("show");
  renderToolModes();
  if (text) $("#tool-input").value = text;
  $("#tool-result-wrap").classList.remove("show");
  $("#tool-result").textContent = "";
  $("#tool-status").textContent = "";
  setTimeout(() => $("#tool-input").focus(), 50);
}
function closeTool() {
  if (toolBusy && toolAbort) toolAbort.abort();
  $("#tool-modal").classList.remove("show");
}
function renderDictCard(el, d) {
  el.innerHTML = "";
  const head = document.createElement("div");
  head.className = "dict-head";
  const word = document.createElement("span");
  word.className = "dict-word";
  word.textContent = d.word || "";
  head.appendChild(word);
  if (d.phonetic) {
    const ph = document.createElement("span");
    ph.className = "dict-ph";
    ph.textContent = d.phonetic;
    head.appendChild(ph);
  }
  el.appendChild(head);

  if (d.meanings && d.meanings.length) {
    const sec = document.createElement("div");
    sec.className = "dict-sec";
    d.meanings.forEach((m) => {
      const row = document.createElement("div");
      row.className = "dict-mean-row";
      const pos = document.createElement("span");
      pos.className = "dict-pos";
      pos.textContent = m.pos || "";
      const zh = document.createElement("span");
      zh.textContent = m.zh || "";
      row.appendChild(pos); row.appendChild(zh);
      sec.appendChild(row);
    });
    el.appendChild(sec);
  }

  if (d.phrases && d.phrases.length) {
    const sec = document.createElement("div");
    sec.className = "dict-sec";
    const label = document.createElement("div");
    label.className = "dict-label";
    label.textContent = "常用搭配";
    sec.appendChild(label);
    d.phrases.forEach((p) => {
      const row = document.createElement("div");
      row.className = "dict-pair";
      row.innerHTML = '<span class="dict-en"></span><span class="dict-zh"></span>';
      row.querySelector(".dict-en").textContent = p.en || "";
      row.querySelector(".dict-zh").textContent = p.zh || "";
      sec.appendChild(row);
    });
    el.appendChild(sec);
  }

  if (d.examples && d.examples.length) {
    const sec = document.createElement("div");
    sec.className = "dict-sec";
    const label = document.createElement("div");
    label.className = "dict-label";
    label.textContent = "例句";
    sec.appendChild(label);
    d.examples.forEach((ex) => {
      const row = document.createElement("div");
      row.className = "dict-example";
      const en = document.createElement("div");
      en.className = "dict-en";
      en.textContent = ex.en || "";
      const zh = document.createElement("div");
      zh.className = "dict-zh";
      zh.textContent = ex.zh || "";
      row.appendChild(en); row.appendChild(zh);
      sec.appendChild(row);
    });
    el.appendChild(sec);
  }
}
async function runTool() {
  if (toolBusy) return;
  const text = $("#tool-input").value.trim();
  if (!text) { toast("先输入要处理的文字"); return; }
  toolBusy = true;
  $("#tool-run").disabled = true;
  $("#tool-run").textContent = "处理中…";
  $("#tool-status").textContent = "正在调用本地模型";
  $("#tool-result-wrap").classList.add("show");
  $("#tool-result").textContent = "";
  toolAbort = new AbortController();
  const isDict = toolMode === "dict";
  try {
    const payload = {
      model: (current() && current().cfg.model) || state.models[0] || "",
      messages: [
        { role: "system", content: TOOL_PROMPTS[toolMode] },
        { role: "user", content: text },
      ],
      stream: false,
      options: { temperature: isDict ? 0.2 : 0.3, top_p: 0.9, num_ctx: 4096 },
    };
    if (isDict) payload.format = "json";
    const resp = await fetch(API + "/api/chat", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload), signal: toolAbort.signal,
    });
    if (!resp.ok) throw new Error("HTTP " + resp.status);
    const d = await resp.json();
    if (d.error) throw new Error(d.error);
    let out = (d.message && d.message.content) || "";
    out = out.replace(/^```[a-z]*\n?/i, "").replace(/```$/, "").trim();
    const resultEl = $("#tool-result");
    if (isDict) {
      let j = null;
      try { j = JSON.parse(out); } catch (e) {}
      if (!j || !j.word || !Array.isArray(j.meanings) || !j.meanings.length) {
        // 模型偶尔输出合法 JSON 但结构不对，自动重试一次
        $("#tool-status").textContent = "格式不对，重试一次…";
        const retry = await fetch(API + "/api/chat", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(Object.assign({}, payload, {
            messages: [
              { role: "system", content: TOOL_PROMPTS.dict + "\n必须严格输出上面那个 JSON 结构，字段名一个都不能少。" },
              { role: "user", content: text },
            ],
            options: Object.assign({}, payload.options, { temperature: 0.1 }),
          })), signal: toolAbort.signal,
        });
        if (retry.ok) {
          const d2 = await retry.json();
          const o2 = ((d2.message && d2.message.content) || "").replace(/^```[a-z]*\n?/i, "").replace(/```$/, "").trim();
          try { j = JSON.parse(o2); } catch (e) {}
        }
      }
      if (j && j.word && Array.isArray(j.meanings) && j.meanings.length) {
        renderDictCard(resultEl, j);
      } else {
        resultEl.textContent = out;
      }
    } else {
      resultEl.textContent = out;
    }
    $("#tool-status").textContent = "完成";
  } catch (err) {
    if (err.name !== "AbortError") {
      $("#tool-result").textContent = "[出错了] " + err.message;
      $("#tool-status").textContent = "";
    }
  } finally {
    toolBusy = false;
    toolAbort = null;
    $("#tool-run").disabled = false;
    $("#tool-run").textContent = "开始处理";
  }
}

function updateQuoteBar() {
  const bar = $("#quote-bar");
  if (state.quote) {
    const c = current();
    const m = c.messages[state.quote.index];
    if (!m) { clearQuote(); return; }
    let content = m.content || "";
    if (m.images && m.images.length) content = "[图片] " + content;
    $("#quote-text").textContent = (m.role === "user" ? "我：" : "AI：") + (content || "(空消息)");
    bar.classList.add("show");
  } else {
    bar.classList.remove("show");
  }
}
function renderKbBar() {
  const bar = $("#kb-bar");
  const conv = current();
  const on = !!(conv && conv.cfg.kb);
  bar.classList.toggle("on", on);
  $("#kb-bar-label").textContent = on
    ? "知识库：当前对话已启用 (" + kbDocs.length + " 个文档)"
    : "知识库：当前对话未启用";
  $("#kb-manage").style.display = on ? "" : "none";
}
function clearQuote() { state.quote = null; updateQuoteBar(); renderMessages(); }
function doQuote() {
  const idx = ctxMenuIndex;
  const c = current();
  const m = c.messages[idx];
  closeCtxMenu();
  if (!m) return;
  state.quote = { index: idx, role: m.role, content: m.content };
  updateQuoteBar(); renderMessages();
  $("#input").focus();
  toast("已引用，输入你的追问");
}
function doDeleteMessage() {
  const idx = ctxMenuIndex;
  const c = current();
  closeCtxMenu();
  const m = c.messages[idx];
  if (!m) return;

  let start = idx, end = idx;
  if (m.role === "user" && c.messages[idx + 1] && c.messages[idx + 1].role === "assistant") {
    end = idx + 1;
  } else if (m.role === "assistant" && idx > 0 && c.messages[idx - 1] && c.messages[idx - 1].role === "user") {
    start = idx - 1;
  }
  const count = end - start + 1;

  if (state.quote) {
    if (state.quote.index >= start && state.quote.index <= end) state.quote = null;
    else if (state.quote.index > end) state.quote.index -= count;
  }
  c.messages.splice(start, count);
  c.tokens = 0;
  save(); renderMessages(); renderCtx(); updateQuoteBar();
  toast(count > 1 ? "已撤回这一轮（" + count + " 条）" : "消息已撤回");
}
const THINK_MODELS = ["qwen3:8b", "qwen3-8b-abliterated-v2:latest", "qwen3-8b-abliterated-v2"];
function isThinkCapable(model) { return THINK_MODELS.indexOf(model || "") !== -1; }
// 晚柚状态词：8b 无法可靠执行"偶尔带括号"（见到指令就每条都带并挤掉逗号），
// 改由程序按概率注入——命中才给一条简短指令，大部分消息不提状态词。
const STATUS_ROLE = "晚柚";
const STATUS_CHANCE = 0.3;
const STATUS_HINT = "\n\n这次回复开头加一个括号写你的小动作或神态，比如（揉了揉眼睛）。只加一个，句中逗号照常写。";
function renderTopbar() {
  const conv = current();
  $("#conv-title").textContent = conv.title;
  $("#role-chip").textContent = conv.cfg.roleName || "默认助手";
  // 顶栏显示对话配置的模型（用户在设置里切的那个），不用残留的 activeModel
  const shownModel = conv.cfg.model || activeModel || "未选择";
  $("#model-chip").textContent = shownModel;
  // 思考开关只给 qwen3:8b 显示（用配置的模型判断，避免发图切到视觉模型时按钮闪没）
  const btn = $("#think-btn");
  const isThinkModel = isThinkCapable(conv.cfg.model);
  btn.style.display = isThinkModel ? "" : "none";
  const on = !!conv.cfg.think;
  btn.classList.toggle("on", on);
  btn.textContent = on ? "💡" : "💡";
  btn.title = isThinkModel ? ("思考模式：" + (on ? "开（点关闭）" : "关（点开启）")) : "";
}
function renderCtx() {
  const conv = current();
  const used = contextTokens(conv);
  const max = conv.cfg.ctx;
  const pct = Math.min(100, Math.round(used / max * 100));
  const fill = $("#ctx-fill");
  fill.style.width = pct + "%";
  fill.className = "ctx-fill" + (pct >= 90 ? " high" : (pct >= 70 ? " mid" : ""));
  $("#ctx-num").textContent = used.toLocaleString() + " / " + max.toLocaleString();
  $("#compact-btn").disabled = conv.messages.length < 4;
}
function renderAll() { renderConvs(); renderMessages(); renderTopbar(); renderCtx(); renderKbBar(); }

/* ---------- 设置抽屉 ---------- */
function renderPresets(system) {
  const el = $("#presets"); el.innerHTML = "";
  const list = allPresets();

  const selectPreset = (p) => {
    $("#cfg-role-name").value = p.name;
    $("#cfg-system").value = p.system;
    // 预设自带参数则应用（如晚柚 0.9/1.3 防复读），并同步显示到滑块
    if (p.params) {
      if (p.params.temp !== undefined) { $("#cfg-temp").value = p.params.temp; $("#v-temp").textContent = p.params.temp; }
      if (p.params.topp !== undefined) { $("#cfg-topp").value = p.params.topp; $("#v-topp").textContent = p.params.topp; }
      if (p.params.repeat !== undefined) { $("#cfg-repeat").value = p.params.repeat; $("#v-repeat").textContent = p.params.repeat; }
    }
    renderPresets(p.system);
    saveSettings(false);
    toast("已切换到「" + p.name + "」" + (p.params ? "（已应用推荐参数）" : ""));
  };

  list.forEach((p) => {
    const wrap = document.createElement("div");
    wrap.className = "preset-wrap";
    const canDelete = !NO_DELETE_PRESETS.includes(p.name);
    const b = document.createElement("button");
    b.className = "preset" + (p.system === system ? " on" : "") + (canDelete ? "" : " preset-fixed");
    b.textContent = p.name;
    b.title = p.name;
    b.onclick = () => selectPreset(p);
    wrap.appendChild(b);
    if (canDelete) {
      const del = document.createElement("span");
      del.className = "preset-del";
      del.textContent = "✕";
      del.title = "删除预设";
      del.onclick = (e) => {
        e.stopPropagation();
        showModal("删除预设", '确定删除预设「' + p.name + '」吗？当前正在使用的角色不受影响。', () => {
          if (customPresets.some((x) => x.name === p.name && x.system === p.system)) {
            customPresets = customPresets.filter((x) => !(x.name === p.name && x.system === p.system));
          } else if (!hiddenPresets.includes(p.name)) {
            hiddenPresets.push(p.name);
          }
          savePresetData();
          renderPresets($("#cfg-system").value);
          toast("已删除预设「" + p.name + "」");
        }, "删除");
      };
      wrap.appendChild(del);
    }
    el.appendChild(wrap);
  });

  // 新建预设：把当前编辑框里的名称和设定存成新预设
  const add = document.createElement("button");
  add.className = "preset-add";
  add.textContent = "＋ 新建";
  add.title = "把上面编辑的角色名称和设定保存为新预设";
  add.onclick = () => {
    const name = $("#cfg-role-name").value.trim();
    const sys = $("#cfg-system").value.trim();
    if (!name || !sys) { toast("请先填好角色名称和设定，再点新建"); return; }
    if (allPresets().some((p) => p.name === name)) { toast("已有同名预设，换个名字"); return; }
    customPresets.push({ name, system: sys });
    savePresetData();
    renderPresets(sys);
    toast("已保存预设「" + name + "」");
  };
  el.appendChild(add);

  const more = $("#presets-more");
  // 用未截断时的真实高度判断是否超过两行（临时去掉限高测量）
  el.classList.add("expanded");
  const fullHeight = el.scrollHeight;
  el.classList.toggle("expanded", presetsExpanded);
  const needsExpand = fullHeight > 66;
  if (!needsExpand && presetsExpanded) { presetsExpanded = false; el.classList.remove("expanded"); }
  more.textContent = !needsExpand ? "" : (presetsExpanded ? "收起 ▲" : "展开全部 ▼");
  more.onclick = needsExpand ? () => { presetsExpanded = !presetsExpanded; renderPresets($("#cfg-system").value); } : null;
}
function fillDrawer() {
  const cfg = current().cfg;
  const sel = $("#cfg-model"); sel.innerHTML = "";
  state.models.forEach((m) => {
    const o = document.createElement("option"); o.value = m; o.textContent = m; o.selected = (m === cfg.model);
    sel.appendChild(o);
  });
  $("#cfg-role-name").value = cfg.roleName;
  $("#cfg-system").value = cfg.system;
  $("#cfg-temp").value = cfg.temp; $("#v-temp").textContent = cfg.temp;
  $("#cfg-topp").value = cfg.topp; $("#v-topp").textContent = cfg.topp;
  $("#cfg-ctx").value = cfg.ctx; $("#v-ctx").textContent = cfg.ctx;
  $("#cfg-threshold").value = cfg.threshold; $("#v-threshold").textContent = Math.round(cfg.threshold * 100) + "%";
  $("#cfg-repeat").value = cfg.repeat; $("#v-repeat").textContent = cfg.repeat;
  renderPresets(cfg.system);
}
function openDrawer() { fillDrawer(); $("#drawer").classList.add("show"); $("#overlay").classList.add("show"); }
function closeDrawer() { $("#drawer").classList.remove("show"); $("#overlay").classList.remove("show"); }
function saveSettings(close = true) {
  const cfg = current().cfg;
  cfg.model = $("#cfg-model").value;
  activeModel = cfg.model;   // 同步，避免顶栏还显示旧模型
  cfg.roleName = $("#cfg-role-name").value.trim() || "默认助手";
  cfg.system = $("#cfg-system").value;
  cfg.temp = Number($("#cfg-temp").value);
  cfg.topp = Number($("#cfg-topp").value);
  cfg.ctx = Number($("#cfg-ctx").value);
  cfg.threshold = Number($("#cfg-threshold").value);
  cfg.repeat = Number($("#cfg-repeat").value);
  save(); renderTopbar(); renderCtx();
  if (close) { closeDrawer(); toast("设置已保存"); }
}

/* ---------- 上下文压缩 ---------- */
async function callChat(messages, cfg, options) {
  const body = {
    model: cfg.model, messages: messages, stream: false,
    options: Object.assign({
      temperature: Number(cfg.temp), top_p: Number(cfg.topp),
      num_ctx: Number(cfg.ctx), repeat_penalty: Number(cfg.repeat),
    }, options || {}),
  };
  const resp = await fetch(API + "/api/chat", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  if (!resp.ok) throw new Error("HTTP " + resp.status);
  const data = await resp.json();
  if (data.error) throw new Error(data.error);
  return data;
}
async function compactConversation(conv, notify = true) {
  if (conv.messages.length < 4) return false;
  const keep = 2;
  const history = conv.messages.filter(m => m.role !== "note");
  const toSummarize = history.slice(0, history.length - keep);
  const rest = history.slice(history.length - keep);
  if (!toSummarize.length) return false;
  const lines = toSummarize.map(m => (m.role === "user" ? "用户" : "助手") + "：" + m.content).join("\n");
  const summaryCfg = Object.assign({}, conv.cfg, { temp: 0.3 });
  toast("正在压缩上下文…");
  try {
    const data = await callChat([
      { role: "system", content: "请把下面的对话压缩成简洁的要点总结，保留关键事实、决定和待办。用中文，不要遗漏重要信息。" },
      { role: "user", content: lines },
    ], summaryCfg, { num_predict: 512 });
    const summary = data.message.content.trim();
    const note = { role: "note", content: "已压缩 " + toSummarize.length + " 条历史消息" };
    const summaryMsg = { role: "user", content: "【历史对话摘要】\n" + summary };
    conv.messages = [note, summaryMsg].concat(rest);
    conv.tokens = data.prompt_eval_count ? data.prompt_eval_count + Math.ceil(summary.length * 0.85) : 0;
    save(); renderMessages(); renderCtx();
    if (notify) toast("上下文已压缩");
    return true;
  } catch (e) {
    toast("压缩失败：" + e.message);
    return false;
  }
}

/* ---------- 发送消息（流式） ---------- */
// 检测回复是否和历史里近几条 AI 回复高度雷同（qwen3 在收敛参数下容易复读）
function isRepetitiveReply(text, history) {
  const norm = (s) => (s || "").replace(/[\s，。！？…、；：""''「」]/g, "");
  const core = (s) => norm(s).replace(/^./, "").slice(0, 20); // 去掉首字（"哼"/"啧"这种）再比前20字
  const t = norm(text);
  if (t.length < 12) return false;
  const tc = core(text);
  if (tc.length < 10) return false;
  const recentAI = history.filter((m) => m.role === "assistant").slice(-3);
  return recentAI.some((m) => {
    const h = norm(m.content);
    if (h.length < 12) return false;
    return h === t || core(m.content) === tc || h.includes(tc) || t.includes(core(m.content));
  });
}
// 思考模式下实时更新思考框；正文出现后思考框保留为可折叠
function renderThinkingLive(aiMsg) {
  const bubbles = $("#messages").querySelectorAll(".msg.assistant");
  const last = bubbles[bubbles.length - 1];
  if (!last) return;
  let box = last.querySelector(".msg-thinking");
  if (!box) {
    box = document.createElement("div");
    box.className = "msg-thinking";
    box.innerHTML = '<div class="th-head">💭 思考过程（点击折叠）</div><div class="th-body"></div>';
    const head = box.querySelector(".th-head");
    head.onclick = () => box.querySelector(".th-body").classList.toggle("collapsed");
    const bubble = last.querySelector(".bubble");
    if (bubble) bubble.parentNode.insertBefore(box, bubble);
  }
  box.querySelector(".th-body").textContent = aiMsg.thinking || "";
}
// 中止正在进行的生成：abort fetch，保留已生成内容，finally 负责收尾
function stopGeneration() {
  if (!state.streaming || !abortController) return;
  abortController.abort();
  abortController = null;
  toast("已停止生成");
}

async function sendMessage() {
  if (state.streaming) return;
  const input = $("#input");
  const text = input.value.trim();
  const hasImages = pendingImages.length > 0;
  if (!text && !hasImages) return;
  const conv = current();

  const quote = state.quote ? { role: state.quote.role, content: state.quote.content } : null;
  state.quote = null; updateQuoteBar();

  let kbRefs = [];
  if (conv.cfg.kb) {
    $("#kb-status").textContent = "正在检索知识库…";
    kbRefs = await kbRetrieve(text);
    $("#kb-status").textContent = kbRefs.length ? "找到 " + kbRefs.length + " 段相关资料" : "知识库没有相关内容";
  }

  if (contextTokens(conv) / conv.cfg.ctx > conv.cfg.threshold && conv.messages.length >= 4) {
    const ok = await compactConversation(conv, false);
    if (ok) toast("上下文接近上限，已自动压缩");
  }

  if (!conv.messages.length) conv.title = (text || "[图片]").length > 18 ? (text || "[图片]").slice(0, 18) + "…" : (text || "[图片]");
  const userMsg = { role: "user", content: text };
  if (quote) userMsg.quote = quote;
  if (hasImages) userMsg.images = pendingImages.slice();
  conv.messages.push(userMsg);
  input.value = ""; input.style.height = "auto";
  conv.draft = "";
  pendingImages = []; imageDrafts[conv.id] = []; renderImgPreview();
  save(); renderConvs(); renderTopbar(); renderMessages();

  const aiMsg = { role: "assistant", content: "", streaming: true, visionLoading: hasImages };
  conv.messages.push(aiMsg);
  renderMessages();
  state.streaming = true;
  $("#send").disabled = false;
  $("#send").textContent = "■ 停止";
  $("#send").classList.add("stop");
  $("#send").title = "点击中止生成（或按 Esc）";

  const cfg = conv.cfg;
  const useVisionNow = hasImages;
  const msgs = conv.messages.filter(m => m !== aiMsg && m.role !== "note");
  // 温和版：只把最后一条带图消息的图片发给模型，更早的历史图转文字标记，避免视觉 token 累积
  let lastImageMsg = null;
  for (let i = msgs.length - 1; i >= 0; i--) {
    if (msgs[i].images && msgs[i].images.length) { lastImageMsg = msgs[i]; break; }
  }
  const history = msgs.map(m => {
    const h = { role: m.role, content: m.content };
    // 只有视觉模型才传图片；纯文字模型收到 images 会 400
    if (m.images && m.images.length) {
      if (useVisionNow && m === lastImageMsg) h.images = m.images;
      else h.content = (m.content || "") + (m.content ? "\n" : "") + "[用户发过一张图片]";
    }
    return h;
  });
  if (quote && history.length) {
    const last = history[history.length - 1];
    if (last.role === "user") {
      last.content = "【我在追问下面这条" + (quote.role === "user" ? "我自己说过的话" : "你之前的回答") + "】\n" +
        quote.content + "\n\n【我的追问】\n" + last.content;
    }
  }
  const notes = conv.messages.filter(m => m.role === "note").map(m => ({ role: "system", content: "【系统】" + m.content }));
  // 晚柚状态词：按概率临时注入，命中才带一个括号动作；发图时不注入，避免干扰视觉模型
  const useStatus = cfg.roleName === STATUS_ROLE && !hasImages && Math.random() < STATUS_CHANCE;
  if (useStatus) aiMsg.statusHint = true;
  const sysMsgs = [{ role: "system", content: cfg.system + (useStatus ? STATUS_HINT : "") }];
  if (kbRefs.length) {
    const refsText = kbRefs.map((r, i) => "【资料" + (i+1) + " · " + r.doc + "】\n" + r.text).join("\n\n");
    sysMsgs.push({ role: "system", content: "下面是用户提供的参考资料，回答时优先依据这些资料，不要编造资料里没有的内容。如果资料里没有答案，就明确说资料中没有。\n\n" + refsText });
    aiMsg.refs = kbRefs.map(r => ({ doc: r.doc, text: r.text }));
  }
  const useVision = hasImages;
  activeModel = useVision ? VISION_MODEL : cfg.model;
  // 切换模型时先卸载上一个，避免 8GB 显存下两个模型抢显存导致 400
  if (lastSentModel && lastSentModel !== activeModel) {
    try {
      await fetch(API + "/api/generate", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: lastSentModel, keep_alive: 0 }) });
      await new Promise(r => setTimeout(r, 800));
    } catch (e) {}
  }
  lastSentModel = activeModel;
  renderTopbar();
  // qwen3 默认就会思考，关闭时必须显式传 think:false，不传参数等于开启
  const isThinkModel = !hasImages && isThinkCapable(activeModel);
  const thinkOn = isThinkModel && !!cfg.think;
  if (thinkOn) aiMsg.think = true;
  const payload = {
    model: activeModel,
    messages: sysMsgs.concat(notes, history),
    stream: true,
    options: {
      temperature: Number(cfg.temp), top_p: Number(cfg.topp),
      num_ctx: Number(cfg.ctx), repeat_penalty: Number(cfg.repeat),
    },
  };
  // 只对 qwen3 传 think 参数：开=true，关=false；其它模型不传（避免不认识该参数报错）
  if (isThinkModel) payload.think = thinkOn;

  abortController = new AbortController();
  let promptTokens = 0;
  try {
    const resp = await fetch(API + "/api/chat", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload), signal: abortController.signal,
    });
    if (!resp.ok) throw new Error("HTTP " + resp.status);
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop();
      for (const line of lines) {
        if (!line.trim()) continue;
        let obj;
        try { obj = JSON.parse(line); } catch (e) { continue; }
        if (obj.error) throw new Error(obj.error);
        if (obj.prompt_eval_count) promptTokens = obj.prompt_eval_count;
        if (obj.message && obj.message.thinking) {
          aiMsg.thinking = (aiMsg.thinking || "") + obj.message.thinking;
          renderThinkingLive(aiMsg);
          $("#messages").scrollTop = $("#messages").scrollHeight;
        }
        if (obj.message && obj.message.content) {
          aiMsg.content += obj.message.content;
          const bubbles = $("#messages").querySelectorAll(".msg.assistant");
          const last = bubbles[bubbles.length - 1];
          if (last) last.querySelector(".bubble").textContent = aiMsg.content;
          $("#messages").scrollTop = $("#messages").scrollHeight;
        }
      }
    }
    if (promptTokens > 0) conv.tokens = promptTokens + (aiMsg.content.length > 0 ? Math.ceil(aiMsg.content.length * 0.85) : 0);

    // 自动防复读：回复和历史里近几条高度雷同时，用更高温度/重复惩罚静默重试一次
    if (!hasImages && isRepetitiveReply(aiMsg.content, history)) {
      toast("检测到复读，正在换种说法…");
      const retryPayload = Object.assign({}, payload, {
        stream: false,
        think: false,
        options: Object.assign({}, payload.options, {
          temperature: Math.max(1.0, Number(cfg.temp) || 0.7),
          repeat_penalty: Math.max(1.35, Number(cfg.repeat) || 1.1),
        }),
      });
      try {
        const rr = await fetch(API + "/api/chat", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(retryPayload), signal: abortController.signal,
        });
        if (rr.ok) {
          const rd = await rr.json();
          const newText = (rd.message && rd.message.content || "").trim();
          if (newText && !isRepetitiveReply(newText, history)) {
            aiMsg.content = newText;
            delete aiMsg.thinking;   // 重试不开思考，清掉旧的思考内容
            aiMsg.retried = true;
          }
        }
      } catch (e) {}
    }
  } catch (err) {
    if (err.name !== "AbortError") aiMsg.content += "\n[出错了] " + err.message;
  } finally {
    state.streaming = false;
    aiMsg.streaming = false;
    delete aiMsg.visionLoading;
    // 只有晚柚保留"句末不加句号"的设定，翻译/润色等预设需要正常标点
    if (conv.cfg.roleName === "晚柚" || conv.cfg.roleName === "傲娇女朋友")
      aiMsg.content = aiMsg.content.replace(/[。]+$/, "");
    $("#send").disabled = false;
    $("#send").textContent = "发送";
    $("#send").classList.remove("stop");
    $("#send").title = "";
    save(); renderMessages(); renderCtx();
  }
}

/* ---------- 事件绑定 ---------- */
function bindEvents() {
  $("#batch-move").onclick = batchMove;
  $("#batch-del").onclick = batchDelete;
  $("#batch-cancel").onclick = exitBatchMode;
  $("#new-chat").onclick = () => { if (!state.streaming) makeConversation(); };
  $("#new-folder").onclick = () => { if (!state.streaming) makeFolder(); };
  $("#settings-btn").onclick = openDrawer;
  $("#drawer-close").onclick = closeDrawer;
  $("#overlay").onclick = closeDrawer;
  $("#save-btn").onclick = () => saveSettings(true);
  $("#send").onclick = () => {
    if (state.streaming) stopGeneration();
    else sendMessage();
  };
  $("#compact-btn").onclick = async () => {
    if (state.streaming) return;
    await compactConversation(current(), true);
  };
  $("#model-chip").onclick = openDrawer;
  $("#think-btn").onclick = () => {
    const conv = current();
    if (!conv || !isThinkCapable(conv.cfg.model)) return;
    conv.cfg.think = !conv.cfg.think;
    save(); renderTopbar();
    toast("思考模式已" + (conv.cfg.think ? "开启" : "关闭"));
  };
  $("#conv-title").onclick = () => {
    const conv = current();
    $("#modal-title").textContent = "重命名对话";
    const msg = $("#modal-msg");
    msg.textContent = "";
    const input = document.createElement("input");
    input.type = "text"; input.id = "rename-input";
    input.style.cssText = "width:100%;border:1px solid var(--line);border-radius:8px;padding:8px 10px;background:#fff;color:var(--text);outline:none";
    input.value = conv.title;
    msg.appendChild(input);
    const ok = $("#modal-ok");
    ok.textContent = "保存"; ok.className = "btn-danger";
    ok.onclick = () => {
      const v = input.value.trim();
      closeModal();
      if (v) { conv.title = v; save(); renderConvs(); renderTopbar(); toast("已重命名"); }
    };
    modalAction = null;
    $("#modal").classList.add("show");
    setTimeout(() => { input.focus(); input.select(); }, 30);
  };
  $("#modal-cancel").onclick = closeModal;
  $("#tip-btn").onclick = () => {
    $("#modal-title").textContent = "怎么写出不像 AI 的角色设定";
    const msg = $("#modal-msg");
    msg.textContent = "";
    msg.innerHTML =
      '<div style="font-size:13px;line-height:1.75;color:var(--text)">' +
      '<p style="margin-bottom:10px"><b>1. 别用抽象形容词。</b>"毒舌、幽默、专业"这类词模型不知道怎么落地，结果只会表演"我在扮演毒舌"，然后滑回客服腔。</p>' +
      '<p style="margin-bottom:10px"><b>2. 给例子，不给形容词。</b>写 1~2 段"我这样问 → 你这样答"的对话，模型照着模仿，比一百个形容词管用。</p>' +
      '<p style="margin-bottom:10px"><b>3. 明确禁止套话。</b>把"作为一个AI""当然可以""希望对你有帮助""首先其次最后"列进禁止清单。</p>' +
      '<p style="margin-bottom:10px"><b>4. 删掉"AI 助手"四个字。</b>一写"你是AI助手"，它就真的用助手腔。改成"你是我面前的朋友/隔壁同事"。</p>' +
      '<p style="margin-bottom:10px"><b>5. 模型越小越要具体。</b>3B/7B 模仿能力有限，指令越具体越好；上面的预设已经按这个原则写好，可以直接改。</p>' +
      '<p style="color:var(--muted)">小提示：把"随机性"调到 0.9~1.1，说话会更不套路。</p>' +
      '</div>';
    const ok = $("#modal-ok");
    ok.textContent = "明白了"; ok.className = "btn-danger";
    ok.onclick = closeModal;
    modalAction = null;
    $("#modal").classList.add("show");
  };
  [["#cfg-temp", "#v-temp"], ["#cfg-topp", "#v-topp"], ["#cfg-ctx", "#v-ctx"],
   ["#cfg-threshold", "#v-threshold", true], ["#cfg-repeat", "#v-repeat"]].forEach(([sel, out, isPct]) => {
    $(sel).oninput = (e) => {
      $(out).textContent = isPct ? Math.round(e.target.value * 100) + "%" : e.target.value;
    };
  });
  const input = $("#input");
  input.addEventListener("input", () => {
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 160) + "px";
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  });
  input.addEventListener("paste", (e) => {
    const files = Array.from(e.clipboardData.files || []);
    if (!files.length) return;
    e.preventDefault();
    const images = files.filter(f => f.type.startsWith("image/"));
    const others = files.filter(f => !f.type.startsWith("image/"));
    if (images.length) addImages(images);
    if (others.length) { toast("检测到粘贴的文件，正在加入知识库…"); uploadFiles(others, true); }
  });

  $("#quote-close").onclick = clearQuote;
  $("#ctx-menu").querySelectorAll(".mi").forEach((mi) => {
    mi.onclick = () => {
      if (mi.dataset.act === "quote") doQuote();
      else if (mi.dataset.act === "delete") doDeleteMessage();
      else if (mi.dataset.act === "copy") {
        const m = current() && current().messages[ctxMenuIndex];
        closeCtxMenu();
        if (!m || !m.content) return;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(m.content).then(() => toast("已复制")).catch(() => fallbackCopy(m.content));
        } else fallbackCopy(m.content);
      }
      else if (mi.dataset.act === "tool") {
        const idx = ctxMenuIndex;
        closeCtxMenu();
        const m = current() && current().messages[idx];
        if (m) openTool(m.content || "");
      }
    };
  });

  // 对话右键菜单
  function closeConvMenu() { $("#conv-menu").classList.remove("show"); convMenuId = null; }
  $("#conv-menu").querySelectorAll(".mi").forEach((mi) => {
    mi.onclick = () => {
      const id = convMenuId;
      closeConvMenu();
      const c = state.convs.find((x) => x.id === id);
      if (!c) return;
      const act = mi.dataset.act;
      if (act === "pin") {
        c.pinned = !c.pinned; save(); renderConvs();
        toast(c.pinned ? "已置顶「" + c.title + "」" : "已取消置顶");
      } else if (act === "rename") {
        const row = document.querySelector('.conv[data-conv-id="' + id + '"]');
        if (row) startRename(c, { target: row, stopPropagation: () => {} });
      } else if (act === "delete") {
        askDelete(c, { stopPropagation: () => {} });
      } else if (act === "move") {
        showFolderPicker(c);
      }
    };
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#conv-menu") && !e.target.closest(".conv")) closeConvMenu();
  });
  $("#kb-btn").onclick = openKb;
  $("#kb-close").onclick = closeKb;
  $("#kb-overlay").onclick = closeKb;
  $("#kb-drop").onclick = () => $("#kb-file").click();
  $("#kb-file").onchange = (e) => { uploadFiles(Array.from(e.target.files)); e.target.value = ""; };
  $("#img-btn").onclick = () => $("#img-file").click();
  $("#img-file").onchange = (e) => { addImages(Array.from(e.target.files)); e.target.value = ""; };

  // 语音模块
  $("#mic-btn").onclick = startVoiceInput;
  try { selectedMicId = localStorage.getItem("localchat_mic_id") || null; } catch (e) {}
  $("#mic-device-btn").onclick = (e) => {
    e.stopPropagation();
    const menu = $("#mic-device-menu");
    if (menu.classList.contains("show")) { menu.classList.remove("show"); return; }
    openMicDeviceMenu(e.currentTarget);
  };
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#mic-device-menu") && !e.target.closest("#mic-device-btn")) {
      $("#mic-device-menu").classList.remove("show");
    }
  });
  $("#voice-btn").onclick = openVoiceModal;
  $("#voice-close").onclick = closeVoiceModal;
  bindQQAdmin();
  let voiceOutsideDown = false;
  $("#voice-modal").addEventListener("mousedown", (e) => { voiceOutsideDown = (e.target.id === "voice-modal"); });
  $("#voice-modal").addEventListener("click", (e) => {
    if (e.target.id === "voice-modal" && voiceOutsideDown) closeVoiceModal();
    voiceOutsideDown = false;
  });
  $("#voice-file").onchange = (e) => { transcribeFiles(Array.from(e.target.files)); e.target.value = ""; };
  $("#voice-clear").onclick = clearTranscribe;
  $("#trans-btn").onclick = translateTranscript;
  document.querySelectorAll("[data-export]").forEach((b) => {
    b.onclick = () => exportSubtitle(b.dataset.export, b.dataset.trans === "1");
  });
  refreshTransModels(); renderExportList(); renderTransProgress(null);
  $("#voice-file-btn").onclick = () => $("#voice-file").click();
  $("#voice-drop").onclick = () => $("#voice-file").click();
  $("#voice-drop").addEventListener("dragover", (e) => e.preventDefault());
  $("#voice-drop").addEventListener("drop", (e) => {
    e.preventDefault(); transcribeFiles(Array.from(e.dataTransfer.files || []));
  });
  const copyText = async (text, what) => {
    if (!text) { toast("还没有" + what); return; }
    try { await navigator.clipboard.writeText(text); toast("已复制" + what); }
    catch (e) { const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); toast("已复制" + what); }
  };
  $("#voice-copy").onclick = () => copyText($("#voice-result").textContent.trim(), "原文");
  $("#trans-copy").onclick = () => copyText($("#voice-result-trans").textContent.trim(), "译文");
  $("#voice-use").onclick = () => {
    const text = $("#voice-result").textContent.trim();
    if (!text) { toast("还没有识别结果"); return; }
    setInputText(text); closeVoiceModal(); toast("已填入输入框");
  };
  $("#trans-use").onclick = () => {
    const text = $("#voice-result-trans").textContent.trim();
    if (!text) { toast("还没有译文"); return; }
    setInputText(text); closeVoiceModal(); toast("已填入输入框");
  };
  $("#voice-lang").onchange = (e) => { voiceLang = e.target.value; };
  $("#live-source").onchange = (e) => { liveSource = e.target.value; };
  $("#live-target").onchange = (e) => { liveTarget = e.target.value; };
  $("#live-no-translate").onchange = (e) => { liveNoTranslate = e.target.checked; };
  $("#live-btn").onclick = openLiveModal;
  $("#live-close").onclick = closeLiveModal;
  $("#live-btn-modal").onclick = toggleLiveTranslation;
  $("#live-modal").addEventListener("click", (e) => {
    if (e.target.id === "live-modal" && voiceOutsideDown) closeLiveModal();
  });
  window.addEventListener("beforeunload", () => {
    if (liveRunning) fetch(API + "/voice/live/stop", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => {});
  });

  // 文本工具
  $("#tool-btn").onclick = () => openTool($("#input").value);
  $("#tool-close").onclick = closeTool;
  // 区分"点击遮罩外部"和"从弹窗内拖选文字到外面松开"：
  // 后者浏览器会在遮罩上补发 click，需检查 mousedown 是否也发生在遮罩上
  let toolOutsideDown = false;
  $("#tool-modal").addEventListener("mousedown", (e) => { toolOutsideDown = (e.target.id === "tool-modal"); });
  $("#tool-modal").onclick = (e) => {
    if (e.target.id === "tool-modal" && toolOutsideDown) closeTool();
    toolOutsideDown = false;
  };
  $("#tool-trans-btn").onclick = (e) => {
    e.stopPropagation();
    $("#tool-trans").classList.toggle("open");
  };
  document.querySelectorAll("#tool-modes > .tool-mode[data-mode]").forEach((b) => {
    b.onclick = () => { toolMode = b.dataset.mode; syncToolModeUI(); };
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#tool-trans")) $("#tool-trans").classList.remove("open");
  });
  $("#tool-run").onclick = runTool;
  $("#tool-input").addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); runTool(); }
  });
  $("#tool-copy").onclick = async () => {
    const text = $("#tool-result").textContent;
    if (!text) return;
    try { await navigator.clipboard.writeText(text); toast("已复制结果"); }
    catch (e) {
      const ta = document.createElement("textarea");
      ta.value = text; document.body.appendChild(ta); ta.select();
      document.execCommand("copy"); ta.remove(); toast("已复制结果");
    }
  };
  $("#tool-use").onclick = () => {
    const text = $("#tool-result").textContent.trim();
    if (!text) { toast("还没有结果"); return; }
    const input = $("#input");
    input.value = text;
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 160) + "px";
    const c = current();
    if (c) { c.draft = text; save(); }
    closeTool();
    input.focus();
    toast("已填入输入框，确认后可发送");
  };
  const composer = $(".composer-box");
  composer.addEventListener("dragover", (e) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); });
  composer.addEventListener("drop", (e) => {
    const files = Array.from(e.dataTransfer.files || []);
    if (!files.length) return;
    e.preventDefault();
    const images = files.filter(f => f.type.startsWith("image/"));
    const others = files.filter(f => !f.type.startsWith("image/"));
    if (images.length) addImages(images);
    if (others.length) uploadFiles(others, true);
  });
  const drop = $("#kb-drop");
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("drag"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("drag"));
  drop.addEventListener("drop", (e) => {
    e.preventDefault(); drop.classList.remove("drag");
    uploadFiles(Array.from(e.dataTransfer.files));
  });
  $("#kb-enabled").onchange = (e) => {
    const conv = current();
    conv.cfg.kb = e.target.checked;
    save(); renderKbBar();
    toast(conv.cfg.kb ? "当前对话已启用知识库" : "当前对话已关闭知识库");
  };
  $("#kb-bar").onclick = (e) => {
    if (e.target.closest("#kb-manage")) { openKb(); return; }
    const conv = current();
    conv.cfg.kb = !conv.cfg.kb;
    $("#kb-enabled").checked = conv.cfg.kb;
    save(); renderKbBar();
    toast(conv.cfg.kb ? "当前对话已启用知识库" : "当前对话已关闭知识库");
  };

  const themeMenu = $("#theme-menu");
  $("#theme-btn").onclick = (e) => {
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    themeMenu.style.left = Math.min(r.left, window.innerWidth - 130) + "px";
    themeMenu.style.top = (r.bottom + 6) + "px";
    themeMenu.classList.toggle("show");
  };
  themeMenu.querySelectorAll(".mi").forEach((mi) => {
    mi.onclick = (e) => {
      e.stopPropagation();
      applyTheme(mi.dataset.theme);
      themeMenu.classList.remove("show");
      toast("已切换到" + mi.textContent.trim().replace(/^\S+\s/, "") + "主题");
    };
  });
  document.addEventListener("click", (e) => {
    if ($("#ctx-menu").classList.contains("show") && !e.target.closest("#ctx-menu")) closeCtxMenu();
    if (!e.target.closest("#theme-menu") && !e.target.closest("#theme-btn")) themeMenu.classList.remove("show");
    if (!e.target.closest("#avatar-menu") && !e.target.closest(".avatar-pick")) closeAvatarMenu();
  });
  // 侧边栏宽度拖拽
  (function () {
    const bar = $("#sidebar-resizer");
    const sidebar = $("#sidebar");
    if (!bar || !sidebar) return;
    let saved = null;
    try { saved = parseFloat(localStorage.getItem("localchat_sidebar_width")); } catch (e) {}
    if (saved && saved >= 160 && saved <= 480) sidebar.style.width = saved + "px";

    let dragging = false, startX = 0, startW = 0;
    bar.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      dragging = true; startX = e.clientX; startW = sidebar.offsetWidth;
      bar.classList.add("dragging");
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
      e.preventDefault();
    });
    document.addEventListener("mousemove", (e) => {
      if (!dragging) return;
      const w = Math.max(160, Math.min(480, startW + e.clientX - startX));
      sidebar.style.width = w + "px";
    });
    document.addEventListener("mouseup", () => {
      if (!dragging) return;
      dragging = false; bar.classList.remove("dragging");
      document.body.style.cursor = ""; document.body.style.userSelect = "";
      try { localStorage.setItem("localchat_sidebar_width", String(sidebar.offsetWidth)); } catch (e) {}
    });
  })();

  window.addEventListener("resize", () => { closeCtxMenu(); themeMenu.classList.remove("show"); closeAvatarMenu(); $("#conv-menu").classList.remove("show"); });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if ($("#tool-modal").classList.contains("show")) closeTool();
    else if (state.streaming) stopGeneration();
  });
}

/* ---------- 语音模块：麦克风输入 / 文件转录 / 实时翻译 ---------- */
let voiceRecorder = null;      // MediaRecorder 实例
let voiceChunks = [];
let voiceBusy = false;
let liveRunning = false;
let voiceLang = "auto";        // 转录/语音输入识别语言
let liveSource = "ja";         // 实时翻译源语言
let liveTarget = "中文";
let liveNoTranslate = false;   // 仅识别不翻译
let selectedMicId = null;      // 用户选中的麦克风 deviceId（null=系统默认）
let transcriptResults = [];    // 转录结果 [{name, text, segments:[{start,end,text}], translated:null|[str]}]
let translatedText = "";       // 当前翻译后的整段文字（显示在 voice-result-trans 译文框）

const TRANS_STORE_KEY = "localchat_transcript_v1";
function saveTranscript() {
  try {
    localStorage.setItem(TRANS_STORE_KEY, JSON.stringify({ results: transcriptResults, translated: translatedText }));
  } catch (e) {
    // 超出 localStorage 配额时静默失败，不影响使用
  }
}
function loadTranscript() {
  try {
    const raw = localStorage.getItem(TRANS_STORE_KEY);
    if (!raw) return false;
    const d = JSON.parse(raw);
    if (!d || !Array.isArray(d.results) || !d.results.length) return false;
    transcriptResults = d.results;
    translatedText = d.translated || "";
    return true;
  } catch (e) {
    return false;
  }
}

function restoreTranscriptUI() {
  if (!transcriptResults.length) return;
  // 重建原文框（带文件名分隔，与转录时一致）
  const multi = transcriptResults.length > 1;
  const orig = transcriptResults.map((r) =>
    (multi ? `【${r.name}】\n` : "") + (r.text || "")
  ).join("\n\n");
  $("#voice-result").textContent = orig.trim();
  $("#voice-result-trans").textContent = translatedText || "";
  renderExportList();
}

function setInputText(text) {
  const input = $("#input");
  input.value = text;
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, 160) + "px";
  const c = current();
  if (c) { c.draft = text; save(); }
}

async function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] || "");
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

function mimeExt(mime) {
  if (/webm/.test(mime)) return "webm";
  if (/ogg/.test(mime)) return "ogg";
  if (/mp4/.test(mime)) return "m4a";
  if (/wav/.test(mime)) return "wav";
  return "webm";
}

function positionMicMenu(menu, anchor) {
  // 弹出在箭头上方，按实际内容高度定位；空间不够时再退回下方
  const r = anchor.getBoundingClientRect();
  const h = menu.offsetHeight;
  menu.style.left = Math.max(8, Math.min(r.left, window.innerWidth - 330)) + "px";
  const above = r.top - h - 8;
  if (above >= 8) menu.style.top = above + "px";
  else menu.style.top = Math.min(r.bottom + 8, window.innerHeight - h - 8) + "px";
}

async function openMicDeviceMenu(anchor) {
  const menu = $("#mic-device-menu");
  if (!menu) return;
  menu.classList.add("show");
  menu.innerHTML = '<div class="mic-dev">读取设备列表…</div>';
  positionMicMenu(menu, anchor);
  try {
    // 先请求一次权限，否则 enumerateDevices 拿不到 deviceId 和标签
    try { await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) {}
    const devices = await navigator.mediaDevices.enumerateDevices();
    const mics = devices.filter((d) => d.kind === "audioinput");
    if (!mics.length) {
      menu.innerHTML = '<div class="mic-dev">没有找到麦克风</div>';
      positionMicMenu(menu, anchor);
      return;
    }
    menu.innerHTML = "";
    const def = document.createElement("div");
    def.className = "mic-dev" + (selectedMicId ? "" : " on");
    def.textContent = "系统默认";
    def.onclick = () => selectMic(null);
    menu.appendChild(def);
    mics.forEach((d) => {
      const item = document.createElement("div");
      item.className = "mic-dev" + (selectedMicId === d.deviceId ? " on" : "");
      item.textContent = d.label || ("麦克风 " + d.deviceId.slice(0, 8));
      item.title = d.label;
      item.onclick = () => selectMic(d.deviceId);
      menu.appendChild(item);
    });
    // 内容变化后重新按实际高度定位到上方
    positionMicMenu(menu, anchor);
  } catch (e) {
    menu.innerHTML = '<div class="mic-dev">无法读取设备：' + (e.message || e) + "</div>";
    positionMicMenu(menu, anchor);
  }
}

function selectMic(deviceId) {
  selectedMicId = deviceId;
  try { localStorage.setItem("localchat_mic_id", deviceId || ""); } catch (e) {}
  $("#mic-device-menu").classList.remove("show");
  toast(deviceId ? "已切换麦克风" : "已恢复系统默认麦克风");
}

async function startVoiceInput() {
  if (voiceBusy) return;
  if (voiceRecorder && voiceRecorder.state === "recording") { stopVoiceInput(); return; }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    toast("浏览器不支持麦克风，请用 Chrome 或 Edge"); return;
  }
  try {
    const audioConstraint = selectedMicId ? { deviceId: { exact: selectedMicId } } : true;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraint });
    voiceChunks = [];
    let mime = "audio/webm";
    for (const m of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"]) {
      if (window.MediaRecorder && MediaRecorder.isTypeSupported(m)) { mime = m; break; }
    }
    voiceRecorder = new MediaRecorder(stream, { mimeType: mime });
    voiceRecorder.ondataavailable = (e) => { if (e.data && e.data.size) voiceChunks.push(e.data); };
    voiceRecorder.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      if (!voiceChunks.length) { toast("没录到声音"); return; }
      voiceBusy = true;
      updateVoiceBtn(true);
      toast("正在识别…");
      try {
        const blob = new Blob(voiceChunks, { type: mime });
        const data = await blobToBase64(blob);
        const r = await fetch(API + "/voice/transcribe", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ data, name: "mic." + mimeExt(mime), language: voiceLang }),
        });
        const d = await r.json();
        if (d.error) throw new Error(d.error);
        const text = (d.text || "").trim();
        if (text) { setInputText(text); toast("识别完成，已填入输入框"); }
        else toast("没听清，再说一次");
      } catch (e) {
        toast("识别失败：" + (e.message || e));
      } finally {
        voiceBusy = false; updateVoiceBtn(false);
      }
    };
    voiceRecorder.start();
    updateVoiceBtn(false, true);
    toast("录音中… 再点一次结束");
  } catch (e) {
    toast("无法使用麦克风：" + (e.message || e));
  }
}

function stopVoiceInput() {
  if (voiceRecorder && voiceRecorder.state === "recording") voiceRecorder.stop();
}

function updateVoiceBtn(busy, recording) {
  const btn = $("#mic-btn");
  if (!btn) return;
  btn.classList.toggle("busy", !!busy);
  btn.classList.toggle("rec", !!recording);
  if (busy) btn.title = "识别中…";
  else if (recording) btn.title = "录音中，点一下结束";
  else btn.title = "语音输入：点一下开始说话";
}

let voiceTasks = [];       // 当前转录任务列表
let voiceAbort = null;     // 当前请求的 AbortController

function renderVoiceTasks() {
  const box = $("#voice-tasks");
  if (!box) return;
  if (!voiceTasks.length) { box.classList.remove("show"); box.innerHTML = ""; return; }
  box.classList.add("show");
  box.innerHTML = "";
  voiceTasks.forEach((t) => {
    const row = document.createElement("div");
    row.className = "voice-task " + t.state;
    const name = document.createElement("span");
    name.className = "vt-name"; name.textContent = t.name; name.title = t.name;
    const state = document.createElement("span");
    state.className = "vt-state";
    state.textContent = t.state === "active" ? "识别中…" : t.state === "done" ? "完成" : t.state === "cancelled" ? "已取消" : "等待";
    row.appendChild(name); row.appendChild(state);
    if (t.state === "active") {
      const btn = document.createElement("button");
      btn.className = "vt-cancel"; btn.textContent = "✕";
      btn.title = "取消这个转录";
      btn.onclick = () => cancelTranscribe(t.id);
      row.appendChild(btn);
    }
    box.appendChild(row);
  });
}

function cancelTranscribe(taskId) {
  const t = voiceTasks.find((x) => x.id === taskId);
  if (!t) return;
  t.state = "cancelled";
  // 通知后端真正中止推理
  fetch(API + "/voice/transcribe/cancel", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ taskId }),
  }).catch(() => {});
  // 前端中止 HTTP 请求
  if (voiceAbort) voiceAbort.abort();
  $("#voice-status").textContent = "已取消";
  renderVoiceTasks();
}

async function transcribeFiles(files) {
  const list = Array.from(files || []);
  if (!list.length) return;
  voiceBusy = true;
  const resultBox = $("#voice-result");
  const status = $("#voice-status");
  $("#voice-modal").classList.add("show");
  status.textContent = "准备中…";
  resultBox.textContent = "";
  $("#voice-result-trans").textContent = "";
  transcriptResults = []; translatedText = "";
  voiceTasks = list.map((f, i) => ({ id: "task_" + Date.now() + "_" + i, name: f.name, state: "wait" }));
  renderVoiceTasks(); renderExportList(); renderTransProgress(null);
  let allText = "";
  try {
    for (let i = 0; i < list.length; i++) {
      const t = voiceTasks[i];
      if (t.state === "cancelled") continue;
      t.state = "active"; renderVoiceTasks();
      status.textContent = "识别中 " + (i + 1) + "/" + list.length + "：" + list[i].name;
      const data = await blobToBase64(list[i]);
      const controller = new AbortController();
      voiceAbort = controller;
      let r, d;
      try {
        r = await fetch(API + "/voice/transcribe", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ data, name: list[i].name, language: voiceLang, taskId: t.id, engine: $("#voice-engine")?.value || "whisper" }),
          signal: controller.signal,
        });
        d = await r.json();
      } catch (e) {
        if (e.name === "AbortError") {
          t.state = "cancelled"; renderVoiceTasks();
          continue;  // 用户取消，跳到下一个
        }
        throw e;
      } finally {
        voiceAbort = null;
      }
      if (d.cancelled) { t.state = "cancelled"; renderVoiceTasks(); continue; }
      if (d.error) throw new Error(d.error);
      transcriptResults.push({
        name: list[i].name,
        text: d.text || "",
        segments: d.segments || [],
        translated: null,
      });
      // 多文件时标注文件名分隔，避免混在一起分不清
      const heading = list.length > 1 ? `【${list[i].name}】\n` : "";
      allText += heading + (d.text || "") + "\n\n";
      resultBox.textContent = allText.trim();
      t.state = "done"; renderVoiceTasks(); renderExportList(); saveTranscript();
    }
    const cancelled = voiceTasks.filter((x) => x.state === "cancelled").length;
    status.textContent = cancelled ? ("完成 · " + (list.length - cancelled) + " 个，取消 " + cancelled + " 个") : ("完成 · " + list.length + " 个文件");
  } catch (e) {
    status.textContent = "失败：" + (e.message || e);
    if (voiceTasks.length) voiceTasks[voiceTasks.length - 1].state = "cancelled";
    renderVoiceTasks();
  } finally {
    voiceBusy = false;
  }
}

function clearTranscribe() {
  voiceTasks = []; renderVoiceTasks();
  transcriptResults = []; translatedText = "";
  $("#voice-result").textContent = "";
  $("#voice-result-trans").textContent = "";
  $("#voice-status").textContent = "";
  try { localStorage.removeItem(TRANS_STORE_KEY); } catch (e) {}
  renderExportList(); renderTransProgress(null);
  fetch(API + "/voice/transcribe/clear", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
  }).then((r) => r.json()).then((d) => toast("已清空" + (d.removed ? "，清理 " + d.removed + " 个缓存文件" : ""))).catch(() => toast("已清空"));
}

function renderExportList() {
  const box = $("#voice-export-list");
  if (!box) return;
  if (!transcriptResults.length) { box.innerHTML = '<span style="color:var(--muted)">转录后在这里选择要导出的文件</span>'; return; }
  box.innerHTML = transcriptResults.map((r, i) =>
    `<label class="voice-check" style="display:block;padding:3px 0"><input type="checkbox" class="export-cb" value="${i}" checked> ${r.name}</label>`
  ).join("");
}

function fmtSrtTime(sec) {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = String(Math.floor(ms / 3600000)).padStart(2, "0");
  const m = String(Math.floor(ms / 60000) % 60).padStart(2, "0");
  const s = String(Math.floor(ms / 1000) % 60).padStart(2, "0");
  const milli = String(ms % 1000).padStart(3, "0");
  return `${h}:${m}:${s},${milli}`;
}
function fmtVttTime(sec) {
  return fmtSrtTime(sec).replace(",", ".");
}

function buildSubtitle(format, useTranslated, indices) {
  const lines = [];
  let idx = 1;
  const list = indices ? indices.map((i) => transcriptResults[i]) : transcriptResults;
  for (const r of list) {
    const segs = r.segments || [];
    if (!segs.length) continue;
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      let text = useTranslated && r.translated ? (r.translated[i] || seg.text) : seg.text;
      text = (text || "").trim();
      if (!text) continue;
      if (format === "srt") {
        lines.push(String(idx++));
        lines.push(`${fmtSrtTime(seg.start)} --> ${fmtSrtTime(seg.end)}`);
        lines.push(text);
        lines.push("");
      } else {
        if (lines.length === 0) lines.push("WEBVTT", "");
        lines.push(`${fmtVttTime(seg.start)} --> ${fmtVttTime(seg.end)}`);
        lines.push(text);
        lines.push("");
      }
    }
  }
  if (format === "vtt" && lines.length === 0) lines.push("WEBVTT", "");
  return lines.join("\n");
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportSubtitle(format, useTranslated) {
  if (!transcriptResults.length) { toast("请先转录音频/视频"); return; }
  // 收集勾选的文件索引
  const checked = [...document.querySelectorAll(".export-cb:checked")].map((cb) => parseInt(cb.value, 10));
  const indices = checked.length ? checked : transcriptResults.map((_, i) => i);
  // 检查选中文件是否都有译文
  const missing = indices.filter((i) => useTranslated && !transcriptResults[i]?.translated);
  if (missing.length) { toast("选中的文件里还有 " + missing.length + " 个没翻译，请先翻译"); return; }

  const prefix = useTranslated ? ($("#trans-target")?.value || "译文") : "原文";
  const files = [];
  for (const i of indices) {
    const r = transcriptResults[i];
    const content = buildSubtitle(format, useTranslated, [i]);
    if (!content.trim()) continue;
    let base = (r.name || "字幕").replace(/\.[^.]+$/, "");
    base = base.replace(/[\\/:*?"<>|]/g, "_").trim() || "字幕";
    files.push({ name: `${prefix}_${base}.${format}`, content: "\ufeff" + content });
  }
  if (!files.length) { toast("没有可导出的字幕（转录结果无时间戳）"); return; }

  // 逐个下载选中的字幕文件；错开触发避免被浏览器当作异常连发拦截
  files.forEach((f, idx) => {
    setTimeout(() => {
      downloadBlob(new Blob([f.content], { type: "text/plain;charset=utf-8" }), f.name);
    }, idx * 250);
  });
  toast("正在导出 " + files.length + " 个字幕文件" + (files.length > 1 ? "（浏览器若询问，请点允许多个下载）" : ""));
}

function refreshTransModels() {
  const sel = $("#trans-model");
  if (!sel) return;
  const cur = sel.value;
  sel.innerHTML = '<option value="">默认翻译模型</option>' +
    (state.models || []).map((m) => `<option value="${m}">${m}</option>`).join("");
  if (cur && [...sel.options].some((o) => o.value === cur)) sel.value = cur;
}

function renderTransProgress(states) {
  const box = $("#trans-progress");
  if (!box) return;
  if (!states || !states.length) { box.innerHTML = ""; return; }
  box.innerHTML = states.map((s) => {
    const icon = s.state === "done" ? "✓" : s.state === "active" ? "⟳" : s.state === "error" ? "✕" : "·";
    const label = s.state === "done" ? "已完成" : s.state === "active" ? (s.done + "/" + s.total) : s.state === "error" ? "失败" : "等待";
    const color = s.state === "done" ? "var(--accent)" : s.state === "error" ? "var(--danger,#d9534f)" : "var(--muted)";
    return `<div style="padding:2px 0;color:${color}">${icon} ${s.name} · ${label}</div>`;
  }).join("");
}

async function translateTranscript() {
  if (!transcriptResults.length) { toast("请先转录音频/视频"); return; }
  // 只翻译勾选的文件（与导出共用勾选列表）
  const checked = [...document.querySelectorAll(".export-cb:checked")].map((cb) => parseInt(cb.value, 10));
  const indices = checked.length ? checked : transcriptResults.map((_, i) => i);
  if (!indices.length) { toast("请先勾选要翻译的文件"); return; }
  const target = $("#trans-target")?.value || "中文";
  const model = $("#trans-model")?.value || "";
  const source = $("#voice-lang")?.value || "auto";
  const status = $("#voice-status");
  const btn = $("#trans-btn");
  btn.disabled = true; btn.textContent = "翻译中…";
  const states = indices.map((i) => ({ name: transcriptResults[i].name, state: "wait", done: 0, total: 0 }));
  renderTransProgress(states);
  status.textContent = "翻译中…";
  let allTranslated = "";
  const totalSegs = indices.reduce((n, i) => {
    const r = transcriptResults[i];
    return n + (r.segments && r.segments.length ? r.segments.length : 1);
  }, 0);
  let doneSegs = 0;
  try {
    for (let k = 0; k < indices.length; k++) {
      const i = indices[k];
      const r = transcriptResults[i];
      states[k].state = "active";
      const segs = r.segments && r.segments.length ? r.segments : [{ text: r.text, start: 0, end: 0 }];
      states[k].total = segs.length;
      renderTransProgress(states);
      const out = [];
      for (let j = 0; j < segs.length; j++) {
        const seg = segs[j];
        doneSegs++; states[k].done = j + 1;
        status.textContent = `翻译中… ${doneSegs}/${totalSegs} · ${r.name}`;
        renderTransProgress(states);
        if (!(seg.text || "").trim()) { out.push(""); continue; }
        const body = { text: seg.text, target, source, model: model || undefined };
        const res = await fetch(API + "/voice/translate", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
        });
        const d = await res.json();
        if (d.error) throw new Error(d.error);
        out.push((d.text || "").trim());
      }
      r.translated = out;
      states[k].state = "done";
      renderTransProgress(states);
      const heading = indices.length > 1 ? `【${r.name}】\n` : "";
      allTranslated += heading + out.join(" ") + "\n\n";
    }
    translatedText = allTranslated.trim();
    $("#voice-result-trans").textContent = translatedText;
    saveTranscript();
    status.textContent = "翻译完成 · " + target;
    toast("翻译完成 " + indices.length + " 个文件");
  } catch (e) {
    // 标记正在处理的文件为失败
    const cur = states.find((x) => x.state === "active");
    if (cur) cur.state = "error";
    renderTransProgress(states);
    status.textContent = "翻译失败：" + (e.message || e);
    toast("翻译失败：" + (e.message || e));
  } finally {
    btn.disabled = false; btn.textContent = "翻译选中文件";
  }
}

async function toggleLiveTranslation() {
  if (liveRunning) {
    try {
      await fetch(API + "/voice/live/stop", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      liveRunning = false; syncLiveUI(); toast("实时翻译已停止");
    } catch (e) { toast("停止失败：" + e.message); }
    return;
  }
  toast("正在启动实时翻译…首次会加载识别模型，稍等");
  try {
    const r = await fetch(API + "/voice/live/start", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ source: liveSource, target: liveTarget, noTranslate: liveNoTranslate }),
    });
    const d = await r.json();
    if (d.error) throw new Error(d.error);
    liveRunning = true; syncLiveUI();
    toast("字幕窗已启动，放到播放器上方即可");
  } catch (e) {
    toast("启动失败：" + e.message);
  }
}

function syncLiveUI() {
  const btn = $("#live-btn");
  const label = $("#live-btn-label");
  // 左下角按钮是"打开窗口"入口：运行时高亮，但文字保持"实时字幕"
  if (btn) btn.classList.toggle("on", liveRunning);
  if (label) label.textContent = liveRunning ? "实时字幕 · 运行中" : "实时字幕";
  const modalBtn = $("#live-btn-modal");
  if (modalBtn) modalBtn.textContent = liveRunning ? "⏹ 停止字幕" : "▶ 启动字幕";
  const src = $("#live-source");
  if (src) src.value = liveSource;
  const tgt = $("#live-target");
  if (tgt) tgt.value = liveTarget;
  const lang = $("#voice-lang");
  if (lang) lang.value = voiceLang;
  const nt = $("#live-no-translate");
  if (nt) nt.checked = liveNoTranslate;
}

function openVoiceModal() {
  $("#voice-modal").classList.add("show");
  refreshTransModels(); renderExportList(); renderTransProgress(null);
  syncLiveUI();
}
function closeVoiceModal() { $("#voice-modal").classList.remove("show"); }
function openLiveModal() {
  $("#live-modal").classList.add("show");
  syncLiveUI();
}
function closeLiveModal() { $("#live-modal").classList.remove("show"); }

/* ---------- QQ 机器人管理 ---------- */
let qqCfg = null;
let qqModels = [];
let qqLogTimer = null;

async function qqApi(path, opts = {}) {
  try {
    const r = await fetch(API + path, {
      method: opts.method || "GET",
      headers: { "Content-Type": "application/json" },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    return await r.json();
  } catch (e) { return { error: e.message }; }
}

function qqSetDot(id, on, off) {
  const el = $(id);
  if (!el) return;
  el.classList.toggle("on", !!on);
  el.classList.toggle("off", !on && off);
}

async function qqRefreshStatus() {
  const d = await qqApi("/qq/status");
  if (d.error) return;
  qqSetDot("#qq-dot-napcat", d.napcat.running, true);
  qqSetDot("#qq-dot-ws", d.websocket.running, true);
  qqSetDot("#qq-dot-bridge", d.bridge.running, true);
  const dot = $("#qq-dot");
  if (dot) dot.style.background = d.bridge.running ? "#4caf50" : "var(--muted)";
  if ($("#qq-acc")) $("#qq-acc").textContent = (d.napcat.accounts || []).join(", ") || "未登录";
  if ($("#qq-ws-url")) $("#qq-ws-url").textContent = d.websocket.url || "—";
  if ($("#qq-bridge-pid")) $("#qq-bridge-pid").textContent = d.bridge.running ? ("PID " + d.bridge.pid) : "未运行";
  if ($("#qq-webui")) $("#qq-webui").href = d.napcat.webui || "#";
  const btn = $("#qq-bridge-toggle");
  if (btn) btn.textContent = d.bridge.running ? "停止桥接" : "启动桥接";
  const master = $("#qq-master-toggle");
  if (master) {
    const anyOn = d.napcat.running || d.bridge.running;
    master.textContent = anyOn ? "⏻ 一键停用机器人" : "▶ 一键启动机器人";
    master.classList.toggle("primary", anyOn);
  }
}

async function qqLoadConfig() {
  const [cfg, models] = await Promise.all([
    qqApi("/qq/config"),
    qqApi("/api/tags").catch(() => ({ models: [] })),
  ]);
  if (cfg.error) return;
  qqCfg = cfg;
  qqModels = (models.models || []).map((m) => m.name)
    .filter((n) => !/embed|bge|nomic/i.test(n))
    .sort();
  const fillSelect = (id, cur) => {
    const sel = $(id);
    if (!sel) return;
    sel.innerHTML = qqModels.map((m) => `<option value="${m}">${m}</option>`).join("");
    if (cur && qqModels.includes(cur)) sel.value = cur;
  };
  fillSelect("#qq-cfg-text", cfg.text_model);
  fillSelect("#qq-cfg-vision", cfg.vision_model);
  const setRange = (id, valId, v, fmt) => {
    const el = $(id); if (el) el.value = v;
    const lab = $(valId); if (lab) lab.textContent = fmt ? fmt(v) : v;
  };
  setRange("#qq-cfg-delay-min", "#qq-val-delay-min", cfg.reply_delay_min, (v) => v + "s");
  setRange("#qq-cfg-delay-max", "#qq-val-delay-max", cfg.reply_delay_max, (v) => v + "s");
  setRange("#qq-cfg-cps", "#qq-val-cps", cfg.chars_per_sec, (v) => v + "字/s");
  setRange("#qq-cfg-priv-sil", "#qq-val-priv-sil", cfg.private_silence, (v) => Math.round(v * 100) + "%");
  setRange("#qq-cfg-group-sil", "#qq-val-group-sil", cfg.group_silence, (v) => Math.round(v * 100) + "%");
  setRange("#qq-cfg-sticker", "#qq-val-sticker", cfg.sticker_chance, (v) => Math.round(v * 100) + "%");
  setRange("#qq-cfg-history", "#qq-val-history", cfg.max_history, (v) => v + "轮");
  if ($("#qq-cfg-at-only")) $("#qq-cfg-at-only").checked = !!cfg.group_at_only;
  if ($("#qq-cfg-names")) $("#qq-cfg-names").value = (cfg.bot_names || []).join(",");
  if ($("#qq-cfg-groups")) $("#qq-cfg-groups").value = (cfg.allowed_groups || []).join(",");
  if ($("#qq-cfg-prompt")) $("#qq-cfg-prompt").value = cfg.system_prompt || "";
  if ($("#qq-cfg-group-prompt")) $("#qq-cfg-group-prompt").value = cfg.group_system_prompt || "";
  setRange("#qq-cfg-temp", "#qq-val-temp", cfg.temperature ?? 0.9, (v) => v);
  setRange("#qq-cfg-topp", "#qq-val-topp", cfg.top_p ?? 0.9, (v) => v);
  setRange("#qq-cfg-repeat", "#qq-val-repeat", cfg.repeat_penalty ?? 1.3, (v) => v);
  if ($("#qq-cfg-split")) $("#qq-cfg-split").checked = cfg.split_enabled !== false;
  setRange("#qq-cfg-split-max", "#qq-val-split-max", cfg.split_max ?? 3, (v) => v + "条");
  setRange("#qq-cfg-gap-min", "#qq-val-gap-min", cfg.split_gap_min ?? 0.5, (v) => v + "s");
  setRange("#qq-cfg-gap-max", "#qq-val-gap-max", cfg.split_gap_max ?? 1.5, (v) => v + "s");
}

async function qqSaveConfig() {
  const cfg = {
    text_model: $("#qq-cfg-text")?.value,
    vision_model: $("#qq-cfg-vision")?.value,
    reply_delay_min: parseFloat($("#qq-cfg-delay-min")?.value),
    reply_delay_max: parseFloat($("#qq-cfg-delay-max")?.value),
    chars_per_sec: parseFloat($("#qq-cfg-cps")?.value),
    private_silence: parseFloat($("#qq-cfg-priv-sil")?.value),
    group_silence: parseFloat($("#qq-cfg-group-sil")?.value),
    sticker_chance: parseFloat($("#qq-cfg-sticker")?.value),
    max_history: parseInt($("#qq-cfg-history")?.value),
    group_at_only: !!$("#qq-cfg-at-only")?.checked,
    bot_names: ($("#qq-cfg-names")?.value || "").split(/[,，]/).map((s) => s.trim()).filter(Boolean),
    allowed_groups: ($("#qq-cfg-groups")?.value || "").split(/[,，]/).map((s) => s.trim()).filter(Boolean),
    system_prompt: $("#qq-cfg-prompt")?.value || "",
    group_system_prompt: $("#qq-cfg-group-prompt")?.value || "",
    temperature: parseFloat($("#qq-cfg-temp")?.value),
    top_p: parseFloat($("#qq-cfg-topp")?.value),
    repeat_penalty: parseFloat($("#qq-cfg-repeat")?.value),
    split_enabled: !!$("#qq-cfg-split")?.checked,
    split_max: parseInt($("#qq-cfg-split-max")?.value),
    split_gap_min: parseFloat($("#qq-cfg-gap-min")?.value),
    split_gap_max: parseFloat($("#qq-cfg-gap-max")?.value),
  };
  const d = await qqApi("/qq/config", { method: "POST", body: cfg });
  toast(d.error ? ("保存失败：" + d.error) : "已保存，自动生效");
}

async function qqLoadMemory() {
  const d = await qqApi("/qq/memory");
  const box = $("#qq-mem-list");
  if (!box) return;
  if (d.error) { box.innerHTML = `<div style="color:var(--muted)">${d.error}</div>`; return; }
  const sessions = d.sessions || {};
  const keys = Object.keys(sessions);
  if (!keys.length) { box.innerHTML = '<div style="color:var(--muted);font-size:12px">还没有记忆记录</div>'; return; }
  box.innerHTML = keys.map((k) => {
    const s = sessions[k];
    const time = s.ts ? new Date(s.ts * 1000).toLocaleString("zh-CN") : "";
    return `<div class="qq-mem-item"><span class="k">${k}</span><span style="color:var(--muted)">${s.turns} 条</span><span class="t">${time}</span><button class="voice-btn small" data-clear="${k}" style="margin-left:6px">清空</button></div>`;
  }).join("");
  box.querySelectorAll("[data-clear]").forEach((b) => {
    b.onclick = async () => {
      const d2 = await qqApi("/qq/memory/clear", { method: "POST", body: { session: b.dataset.clear } });
      toast(d2.msg || "已清空"); qqLoadMemory();
    };
  });
}

async function qqLoadLongmem() {
  const d = await qqApi("/qq/longmem");
  const box = $("#qq-lm-list");
  const sel = $("#qq-lm-session");
  if (!box || !sel) return;
  const sessions = d.sessions || {};
  const keys = Object.keys(sessions);
  // 会话下拉
  const cur = sel.value;
  sel.innerHTML = keys.length
    ? keys.map((k) => `<option value="${k}">${k}</option>`).join("")
    : '<option value="private_default">默认私聊（未指定QQ）</option>';
  if (cur && keys.includes(cur)) sel.value = cur;
  const sk = sel.value;
  const items = sessions[sk] || [];
  if (!items.length) {
    box.innerHTML = '<div style="color:var(--muted);font-size:12px">这个会话还没有长期记忆。聊点重要的，或直接手动记一条。</div>';
    return;
  }
  box.innerHTML = items.map((it) => {
    const src = it.from === "manual" ? "手动" : "自动";
    const time = it.ts ? new Date(it.ts * 1000).toLocaleDateString("zh-CN") : "";
    return `<div class="qq-mem-item"><span class="k" style="font-size:11px">${src}</span><span style="flex:1">${it.text}</span><span class="t">${time}</span><button class="voice-btn small" data-lmrm="${it.idx}" style="margin-left:6px">删</button></div>`;
  }).join("");
  box.querySelectorAll("[data-lmrm]").forEach((b) => {
    b.onclick = async () => {
      const r = await qqApi("/qq/longmem/remove", { method: "POST", body: { session: sk, idx: b.dataset.lmrm } });
      toast(r.msg || r.error || "已删"); qqLoadLongmem();
    };
  });
}

async function qqLoadStickers() {
  const d = await qqApi("/qq/stickers");
  const box = $("#qq-sticker-list");
  if (!box) return;
  const list = d.stickers || [];
  if (!list.length) {
    box.innerHTML = '<div style="color:var(--muted);font-size:12px">还没有表情包。上传几张，然后给它们打标签吧。</div>';
    return;
  }
  box.innerHTML = list.map((s, i) => `
    <div class="qq-sticker-item" style="border:1px solid var(--line);border-radius:8px;padding:10px;margin-bottom:8px">
      <div style="display:flex;align-items:center;gap:10px">
        <img src="/qq_stickers/${encodeURIComponent(s.name)}" style="width:48px;height:48px;object-fit:contain;border-radius:6px" onerror="this.style.display='none'">
        <div style="flex:1;min-width:0">
          <div style="font-size:12px;font-weight:500;overflow:hidden;text-overflow:ellipsis">${s.name}</div>
          <div style="font-size:11px;color:var(--muted)">${s.size_kb} KB</div>
        </div>
        <button class="voice-btn small" data-st-del="${i}" style="color:var(--danger,#d9534f)">删</button>
      </div>
      <div class="qq-field" style="margin:8px 0 0;gap:6px">
        <label style="width:56px">标签</label>
        <input type="text" value="${(s.tags || []).join(',')}" data-st-tags="${i}" placeholder="开心,摸鱼,无语" style="flex:1">
        <button class="voice-btn small" data-st-save="${i}">保存</button>
      </div>
    </div>`).join("");
  box.querySelectorAll("[data-st-save]").forEach((b) => {
    b.onclick = async () => {
      const i = b.dataset.stSave;
      const r = await qqApi("/qq/sticker/tags", { method: "POST", body: {
        name: list[i].name, tags: box.querySelector(`[data-st-tags="${i}"]`).value, desc: list[i].desc,
      }});
      toast(r.msg || r.error || "已保存"); qqLoadStickers();
    };
  });
  box.querySelectorAll("[data-st-del]").forEach((b) => {
    b.onclick = async () => {
      if (!confirm("删除这个表情包？")) return;
      const r = await qqApi("/qq/sticker/delete", { method: "POST", body: { name: list[b.dataset.stDel].name } });
      toast(r.msg || r.error || "已删"); qqLoadStickers();
    };
  });
}

async function qqLoadLogs() {
  const d = await qqApi("/qq/logs?n=150");
  const box = $("#qq-log-box");
  if (!box) return;
  if (d.error) { box.textContent = d.error; return; }
  const lines = d.lines || [];
  box.textContent = lines.length ? lines.join("\n") : "（暂无日志）";
  box.scrollTop = box.scrollHeight;
}

function openQQModal() {
  $("#qq-modal").classList.add("show");
  qqRefreshStatus(); qqLoadConfig(); qqLoadMemory(); qqLoadLogs();
}

function closeQQModal() {
  $("#qq-modal").classList.remove("show");
  if (qqLogTimer) { clearInterval(qqLogTimer); qqLogTimer = null; }
}

function bindQQAdmin() {
  $("#qq-btn").onclick = openQQModal;
  $("#qq-close").onclick = closeQQModal;
  $("#qq-modal").addEventListener("click", (e) => {
    if (e.target.id === "qq-modal") closeQQModal();
  });
  // tabs
  document.querySelectorAll(".qq-tab").forEach((tab) => {
    tab.onclick = () => {
      document.querySelectorAll(".qq-tab").forEach((t) => t.classList.remove("active"));
      document.querySelectorAll(".qq-pane").forEach((p) => p.classList.remove("active"));
      tab.classList.add("active");
      $("#qq-pane-" + tab.dataset.tab)?.classList.add("active");
      if (tab.dataset.tab === "memory") { qqLoadMemory(); qqLoadLongmem(); }
      if (tab.dataset.tab === "stickers") qqLoadStickers();
      if (tab.dataset.tab === "logs") qqLoadLogs();
    };
  });
  // status buttons
  $("#qq-refresh").onclick = qqRefreshStatus;
  $("#qq-master-toggle").onclick = async () => {
    const st = await qqApi("/qq/status");
    const anyOn = st.napcat?.running || st.bridge?.running;
    if (anyOn) {
      if (!confirm("确定停用 QQ 机器人？会断开桥接并让 QQ 下线。")) return;
      const d = await qqApi("/qq/stop-all", { method: "POST", body: {} });
      toast(d.msg || "已停用");
    } else {
      toast("正在启动机器人…");
      const d1 = await qqApi("/qq/napcat/start", { method: "POST", body: {} });
      await new Promise((r) => setTimeout(r, 3000));
      const d2 = await qqApi("/qq/bridge/start", { method: "POST", body: {} });
      toast("已启动：NapCat + 桥接");
    }
    setTimeout(qqRefreshStatus, 1500);
  };
  $("#qq-start-napcat").onclick = async () => {
    toast("正在启动 NapCat…");
    const d = await qqApi("/qq/napcat/start", { method: "POST", body: {} });
    toast(d.error || d.msg || "已发送启动命令");
    setTimeout(qqRefreshStatus, 3000);
  };
  $("#qq-bridge-toggle").onclick = async () => {
    const st = await qqApi("/qq/status");
    const running = st.bridge?.running;
    const d = await qqApi(running ? "/qq/bridge/stop" : "/qq/bridge/start", { method: "POST", body: {} });
    toast(d.error || d.msg || "操作完成");
    setTimeout(qqRefreshStatus, 1500);
  };
  // settings
  $("#qq-save").onclick = qqSaveConfig;
  $("#qq-reset-config").onclick = async () => {
    if (!confirm("恢复默认的模型、参数和触发设置？人设提示词不会被改动。")) return;
    // 注意：故意不包含 system_prompt —— 恢复默认不影响人设
    const defaults = {
      text_model: "qwen3:8b", vision_model: "qwen3-vl:4b",
      reply_delay_min: 1.2, reply_delay_max: 4.0, chars_per_sec: 12,
      private_silence: 0.05, group_silence: 0.55, sticker_chance: 0.06,
      max_history: 12, group_at_only: true, bot_names: ["bot", "机器人", "助手"], allowed_groups: [],
      temperature: 0.9, top_p: 0.9, repeat_penalty: 1.3,
      split_enabled: true, split_max: 3, split_gap_min: 0.5, split_gap_max: 1.5,
    };
    await qqApi("/qq/config", { method: "POST", body: defaults });
    qqLoadConfig(); toast("已恢复默认（人设未改动）");
  };
  // range 实时显示
  const ranges = [
    ["#qq-cfg-delay-min", "#qq-val-delay-min", (v) => v + "s"],
    ["#qq-cfg-delay-max", "#qq-val-delay-max", (v) => v + "s"],
    ["#qq-cfg-cps", "#qq-val-cps", (v) => v + "字/s"],
    ["#qq-cfg-priv-sil", "#qq-val-priv-sil", (v) => Math.round(v * 100) + "%"],
    ["#qq-cfg-group-sil", "#qq-val-group-sil", (v) => Math.round(v * 100) + "%"],
    ["#qq-cfg-sticker", "#qq-val-sticker", (v) => Math.round(v * 100) + "%"],
    ["#qq-cfg-history", "#qq-val-history", (v) => v + "轮"],
    ["#qq-cfg-temp", "#qq-val-temp", (v) => v],
    ["#qq-cfg-topp", "#qq-val-topp", (v) => v],
    ["#qq-cfg-repeat", "#qq-val-repeat", (v) => v],
    ["#qq-cfg-split-max", "#qq-val-split-max", (v) => v + "条"],
    ["#qq-cfg-gap-min", "#qq-val-gap-min", (v) => v + "s"],
    ["#qq-cfg-gap-max", "#qq-val-gap-max", (v) => v + "s"],
  ];
  ranges.forEach(([id, lab, fmt]) => {
    $(id)?.addEventListener("input", (e) => { $(lab).textContent = fmt(e.target.value); });
  });
  // memory
  $("#qq-mem-refresh").onclick = qqLoadMemory;
  // long-term memory
  $("#qq-lm-session").onchange = qqLoadLongmem;
  $("#qq-lm-add").onclick = async () => {
    const text = ($("#qq-lm-input")?.value || "").trim();
    if (!text) { toast("先写点内容"); return; }
    const session = $("#qq-lm-session")?.value || "private_default";
    const d = await qqApi("/qq/longmem/add", { method: "POST", body: { session, text } });
    toast(d.msg || d.error || "已记住");
    if ($("#qq-lm-input")) $("#qq-lm-input").value = "";
    qqLoadLongmem();
  };
  $("#qq-lm-input")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") $("#qq-lm-add").click();
  });
  $("#qq-lm-clear").onclick = async () => {
    const session = $("#qq-lm-session")?.value;
    if (!session) { toast("没有会话"); return; }
    if (!confirm("清空「" + session + "」的长期记忆？")) return;
    const d = await qqApi("/qq/longmem/clear", { method: "POST", body: { session } });
    toast(d.msg || "已清空"); qqLoadLongmem();
  };
  $("#qq-mem-clear-all").onclick = async () => {
    if (!confirm("确定清空所有私聊和群聊记忆？")) return;
    const d = await qqApi("/qq/memory/clear", { method: "POST", body: {} });
    toast(d.msg || "已清空"); qqLoadMemory();
  };
  // stickers
  $("#qq-sticker-open").onclick = async () => {
    const d = await qqApi("/qq/stickers/open", { method: "POST", body: {} });
    if (d.error) toast("打不开：" + d.error);
  };
  $("#qq-sticker-upload").onclick = () => {
    const f = $("#qq-sticker-file")?.files?.[0];
    if (!f) { toast("先选一张图"); return; }
    const reader = new FileReader();
    reader.onload = async () => {
      const b64 = String(reader.result).split(",")[1] || "";
      const r = await qqApi("/qq/sticker/upload", { method: "POST", body: { name: f.name, data: b64 } });
      toast(r.msg || r.error || "已上传");
      if ($("#qq-sticker-file")) $("#qq-sticker-file").value = "";
      qqLoadStickers();
    };
    reader.readAsDataURL(f);
  };
  // logs
  $("#qq-log-refresh").onclick = qqLoadLogs;
  $("#qq-log-auto").onchange = (e) => {
    if (e.target.checked) {
      qqLoadLogs(); qqLogTimer = setInterval(qqLoadLogs, 3000);
    } else if (qqLogTimer) { clearInterval(qqLogTimer); qqLogTimer = null; }
  };
}

/* ---------- 启动 ---------- */
async function init() {
  let savedTheme = "light";
  try { savedTheme = localStorage.getItem("localchat_theme") || "light"; } catch (e) {}
  applyTheme(["light", "dark", "fresh"].includes(savedTheme) ? savedTheme : "light");
  load(); restoreDraft(); renderAll();
  // 恢复上次转录结果（刷新/关闭页面后仍可导出字幕）
  if (loadTranscript()) restoreTranscriptUI();
  // 已移除旧版全局知识库的一次性迁移：该逻辑会按浏览器 profile 反复复制同一份索引，产生大量冗余副本
  try {
    const r = await fetch(API + "/api/tags");
    const d = await r.json();
    state.models = (d.models || []).filter((m) => {
      const name = m.name || "";
      // 排除视觉模型、向量模型、翻译专用模型（hy-mt 只给实时字幕用，不适合聊天）
      if (name === VISION_MODEL || /embed|bge|nomic/i.test(name) || /hy-mt|hy_mt/i.test(name)) return false;
      const c = m.capabilities || [];
      return c.includes("completion") || !/vl|vision|llava/i.test(name);
    }).map((m) => m.name);
    state.convs.forEach((c) => {
      if (!c.cfg.model || !state.models.includes(c.cfg.model)) c.cfg.model = state.models[0] || "";
    });
    if (!current().cfg.model && state.models.length) current().cfg.model = state.models[0];
    activeModel = current().cfg.model;
    save(); fillDrawer(); renderCtx(); renderTopbar();
    $("#status").textContent = "● 已连接 · " + state.models.length + " 个模型";
  } catch (e) {
    $("#status").textContent = "● Ollama 未连接";
  }
  // 启动后温和地聚焦输入框：绝不调用 window.focus() 或用轮询抢焦点，
  // 否则会撞掉用户刚点出来的光标。焦点已在任意输入控件上就不打扰。
  const inputEl = $("#input");
  if (inputEl) {
    const isTyping = (el) => el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
    const tryFocus = () => {
      if (!document.hasFocus()) return;              // 页面没激活，脚本抢焦点无效
      if (isTyping(document.activeElement)) return;  // 用户正在输入，绝不打断
      inputEl.focus();
    };
    tryFocus();
    setTimeout(tryFocus, 600);                       // 初始化完成后再试一次
    window.addEventListener("focus", tryFocus);     // 用户切回窗口时补一次
  }
}
bindEvents();
init();

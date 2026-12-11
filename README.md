# 柚盒 🍊

一个**本地运行**的多模态聊天程序 + QQ 机器人「晚柚」。

模型跑在自己机器上（Ollama），数据留本地，不依赖任何云端 API。既能当桌面聊天窗口用，也能通过 NapCat 接到 QQ，让晚柚在私聊和群里陪聊。

> 名字由来：柚盒 = 装晚柚的盒子。晚柚是个人设——高二女生，嘴硬心软，爱猫爱番剧。

---

## 目录

- [能做什么](#能做什么)
- [运行要求](#运行要求)
- [安装与启动](#安装与启动)
- [功能详解](#功能详解)
- [配置参考](#配置参考)
- [QQ 机器人搭建](#qq-机器人搭建)
- [隐私说明](#隐私说明)
- [常见问题](#常见问题)
- [目录结构](#目录结构)

---

## 能做什么

### 桌面程序

- **文字对话**：连本地 Ollama 模型，多会话、多角色预设，可自定义人设
- **看图理解**：发图片让模型识别、描述、解读（用视觉模型）
- **语音输入**：按住录音转文字（Whisper / sherpa-onnx 两条路线）
- **实时翻译**：边说边翻译，中英日等
- **知识库**：导入本地文档（PDF/Word/Excel/PPT），检索后回答
- **文本润色**：右键选中文本，让模型改写/翻译/缩短

### QQ 机器人「晚柚」

- **私聊 / 群聊双人设**：私聊是一对一嘴硬心软；群里是普通群友，爱打游戏看番、接话茬、不黏人
- **记忆系统**：短期上下文 + 长期记忆，群聊里能分清"谁说的"
- **语义表情包**：从图片里按标签挑情绪匹配的图发（需自己准备图库）
- **拟人化**：回复分 1-3 条随机发送、带延迟、有沉默率、会引用消息
- **管理界面**：网页里改人设、模型、概率、记忆、表情包，不用碰代码

---

## 运行要求

| 项目 | 要求 |
|---|---|
| 系统 | Windows（启动脚本是 .bat；核心 Python 代码跨平台） |
| Python | 3.10+（开发用 3.13） |
| Ollama | 任意新版，需能拉 qwen3:8b（约 5.5GB）和 qwen3-vl:4b（约 3GB） |
| 内存 | 建议 16GB+（跑 8B 模型） |
| 显卡 | 非必需，有 NVIDIA 显卡会快很多 |

QQ 机器人功能额外需要：[NapCat](https://github.com/NapNeko/NapCatQQ) + 一个**小号** QQ（第三方协议有封号风险，别用主号）。

---

## 安装与启动

### 1. 装依赖

```bash
pip install pillow beautifulsoup4 opencc openpyxl python-docx python-pptx pypdf numpy
```

可选（语音功能才需要，不装不影响文字聊天）：

```bash
pip install faster-whisper soundcard soundfile av sherpa-onnx
```

### 2. 装 Ollama 和模型

去 [ollama.com](https://ollama.com) 装 Ollama，然后：

```bash
ollama pull qwen3:8b
ollama pull qwen3-vl:4b
```

代码里默认文字模型是 `qwen3:8b`，视觉模型是 `qwen3-vl:4b`。想用别的（比如无限制的 abliterated 版）在设置页里改。

### 3. 启动

双击 `启动LocalChat.bat`，它会自动拉起 Ollama 和本地服务，然后打开应用窗口。

或者手动：

```bash
python server.py
```

浏览器访问 `http://127.0.0.1:8741`。

### 4.（可选）接 QQ 机器人

见下面的 [QQ 机器人搭建](#qq-机器人搭建)。

---

## 功能详解

### 切换模型 / 角色

左侧栏切换会话，顶部选模型。角色预设在设置里编辑，也可以新建自己的。每个会话独立记忆。

### 看图

直接粘贴或拖拽图片进输入框，会自动走视觉模型。模型认图的质量取决于视觉模型本身。

### 语音输入

点输入框旁的麦克风按钮（需在设置里选对麦克风设备）。录音走本地 Whisper 转文字，不上传云端。首次使用要下载语音模型。

### 实时翻译

工具区里的"实时翻译"，边说边出译文，适合口语练习或看外语视频。

### 知识库

导入 PDF / Word / Excel / PPT，程序切块建索引（存在 `kb/` 目录），对话时检索相关内容喂给模型。适合问自己的文档。

### 文本润色

选中输入框里的文字右键，有"润色 / 翻译 / 缩短"等快捷操作，用文本编辑专用提示词处理，不废话。

### AI 头像

点聊天气泡旁的头像能切换，内置几个选项，也可以把自己的图片放进 `assets/` 再加进去。

---

## 配置参考

所有可调项都在网页设置页里，改完下条消息就生效（热重载），也能直接改 `qq_bridge_config.json`。

### 聊天参数

| 参数 | 说明 | 默认 |
|---|---|---|
| `temperature` | 随机度，越高越发散 | 0.9 |
| `top_p` | 核采样 | 0.9 |
| `repeat_penalty` | 重复惩罚，防车轱辘话 | 1.3 |
| `max_history` | 带多少轮历史上下文 | 12 |
| `reply_delay_min/max` | 回复前延迟秒数（拟人化） | 1.2 / 4 |
| `chars_per_sec` | 打字速度，长回复额外等 | 12 |

### 拟人化参数

| 参数 | 说明 | 默认 |
|---|---|---|
| `private_silence` | 私聊沉默率（0=每条都回） | 0.05 |
| `group_silence` | 群聊非@消息的沉默率 | 0.55 |
| `group_at_only` | 只回被@的消息 | true |
| `sticker_chance` | 发表情包概率（0=不发） | 0.06 |
| `split_enabled` | 回复是否分段发 | true |
| `split_max` | 最多分几段（1-5） | 3 |
| `split_gap_min/max` | 段与段之间延迟 | 0.5 / 1.5 |

> 群聊沉默率设 0 = 所有群消息都插话；但 `group_at_only` 开着时只回被@的，两个开关会互相影响。

### 人设

`system_prompt` 是私聊人设，`group_system_prompt` 是群聊人设，完全分开。设置页里各有一个编辑框，随便改。恢复默认不会影响人设。

---

## QQ 机器人搭建

### 1. 装 NapCat

按 [NapCat 官方文档](https://github.com/NapNeko/NapCatQQ) 安装。用**小号**登录。

### 2. 配 WebSocket

在 NapCat WebUI 里新建「WebSocket 服务器（正向 WS）」：
- 端口 `3001`
- 消息格式选 **Array**
- 设一个 token（随便一串字符）

### 3. 写配置

在项目目录新建 `qq_bridge_config.json`，最少填这些：

```json
{
  "ws_url": "ws://127.0.0.1:3001",
  "token": "你在 NapCat 里设的 token",
  "text_model": "qwen3:8b",
  "vision_model": "qwen3-vl:4b"
}
```

完整字段见 `qq_bridge.py` 顶部的 `DEFAULTS`。

### 4. 启动桥接

双击 `启动QQ机器人.bat`（先按你的 NapCat 路径和 QQ 号改脚本里那行），或手动：

```bash
python qq_bridge.py
```

### 5. 表情包（可选）

桥接会按标签从 `qq_stickers/` 目录挑图发。想用自己的图库：
1. 把图片放进 `qq_stickers/`
2. 用 `label_stickers.py` 批量打标签（需要视觉模型）
3. 标签存在 `qq_stickers.json`

表情包目录、聊天记录、记忆都不在仓库里，需自己准备——这是故意的，见隐私说明。

---

## 隐私说明

- 所有数据（聊天记录、记忆、配置、表情包）默认只存本地，**不会**随代码库提供。
- 以下文件被 `.gitignore` 排除，需自己创建：`qq_bridge_config.json`、`qq_bridge_memory.json`、`qq_longmemory.json`、`qq_stickers/`
- `qq_admin.py` 里的 `QQ_BOT_ACCOUNT` 和 `NAPCAT_WEBUI_TOKEN` 从环境变量读取，代码里没有硬编码密钥。
- 程序只监听 `127.0.0.1`，不对外网开放。

---

## 常见问题

**Q：启动脚本闪退 / 打不开页面？**
A：先手动 `python server.py` 看报什么错。常见是端口 8741 被占用，或 Python 没装。

**Q：模型回复很慢？**
A：8B 模型在 CPU 上大概 3-8 token/秒，正常。有 NVIDIA 显卡会快很多。也可以在设置里换小模型（如 qwen3:4b）。

**Q：QQ 机器人连不上 NapCat？**
A：检查三样：NapCat 的 3001 端口在监听、token 两边一致、消息格式是 Array。

**Q：机器人不回复？**
A：私聊看 `private_silence`；群聊看 `group_silence` 和 `group_at_only`——如果"只回@"开着，必须@它或叫名字才回。

**Q：表情包发个不停？**
A：把 `sticker_chance` 调低或设 0。设 0 时连提示词都不注入表情包指引，模型不会写表情标记。

**Q：回复总是没标点？**
A：qwen3 有时会用空格代替逗号。私聊人设开头有"标点铁律"，但模型不一定完全遵守——这是模型特性，不是 bug。

**Q：能换模型吗？**
A：能。设置页里改 `text_model` / `vision_model`，填 Ollama 里已有的模型名。

---

## 目录结构

```
app.js / index.html      前端界面（原生 JS，无框架）
server.py                本地 HTTP 服务（默认 127.0.0.1:8741）
kb.py                    知识库（本地检索）
voice_engine.py          语音输入
live_translate.py        实时翻译
stream_asr.py            流式语音识别
qq_bridge.py             QQ 桥接（连 NapCat 的 OneBot WebSocket）
qq_admin.py              QQ 机器人管理后端
label_stickers.py        表情包批量打标签脚本
assets/                  图标和头像
启动LocalChat.bat        一键启动桌面程序
启动QQ机器人.bat         一键启动 QQ 桥接
```

---

## 图标

`assets/icon.ico`、`assets/icon-256.png` 由 `assets/make_icon_from_photo.py` 从 `assets/ai.png` 生成。

---

有问题是干脆提 issue，还是直接改？都行。

# 柚盒 🍊

一个**本地运行**的多模态聊天程序 + QQ 机器人「晚柚」。

模型跑在自己机器上（Ollama），数据留本地，不依赖任何云端 API。既能当桌面聊天窗口用，也能通过 NapCat 接到 QQ，让晚柚在私聊和群里陪聊。

## 能做什么

- **本地聊天**：文字对话、看图理解、语音输入、实时翻译、知识库问答
- **QQ 机器人**：私聊/群聊双人设、长期+短期记忆、按语义自动发图片表情包、分段发送、拟人化延迟和沉默率
- **全部可调**：人设提示词、模型参数、触发概率都在设置页里改，不用动代码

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
assets/                  图标和头像
```

## 快速开始

### 1. 装依赖

```bash
pip install pillow beautifulsoup4 opencc openpyxl python-docx python-pptx pypdf numpy
```

可选（按需装，不装不影响核心功能）：

```bash
pip install faster-whisper soundcard soundfile av sherpa-onnx   # 语音相关
```

Ollama 装好并拉模型：

```bash
ollama pull qwen3:8b
ollama pull qwen3-vl:4b
```

### 2. 启动桌面程序

双击 `启动LocalChat.bat`，或手动：

```bash
python server.py
```

浏览器打开 `http://127.0.0.1:8741`。

### 3.（可选）接 QQ 机器人

需要额外装 [NapCat](https://github.com/NapNeko/NapCatQQ)，然后：

1. 在 NapCat WebUI 里新建 WebSocket 服务器，端口 `3001`，消息格式选 Array，设一个 token
2. 在项目目录新建 `qq_bridge_config.json`（结构见 `qq_bridge.py` 顶部的 `DEFAULTS`），填好 `ws_url` 和 `token`
3. 双击 `启动QQ机器人.bat`（先按你的 NapCat 路径和 QQ 号改脚本里那行）

详细步骤见 [QQ机器人-安装使用说明.md](QQ机器人-安装使用说明.md)。

> ⚠️ 建议用小号。第三方 QQ 协议有封号风险。

## 隐私说明

- 所有数据（聊天记录、记忆、配置）默认只存本地，**不会**随代码库提供。
- `qq_bridge_config.json`、`qq_bridge_memory.json`、`qq_longmemory.json`、`qq_stickers/` 均不在仓库里，需自己准备。
- `qq_admin.py` 里的 `QQ_BOT_ACCOUNT` 和 `NAPCAT_WEBUI_TOKEN` 从环境变量读取。

## 图标

`assets/icon.ico`、`assets/icon-256.png` 由 `assets/make_icon_from_photo.py` 从 `assets/ai.png` 生成。

---

名字由来：柚盒 = 装晚柚的盒子。晚柚是个人设——高二女生，嘴硬心软，爱猫爱番剧。

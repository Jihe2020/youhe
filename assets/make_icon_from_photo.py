"""用指定的插画生成 LocalChat 的程序图标(ico) 和默认 AI 头像(png)。
源图：正方形人物特写，直接高质量缩放即可。
运行：python assets/make_icon_from_photo.py
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "vendor"))
from PIL import Image

SRC = os.path.join(HERE, "ai.png")  # 源图就是项目内的头像原图，不依赖外部路径
OUT_ICO = os.path.join(HERE, "icon.ico")
OUT_PNG = os.path.join(HERE, "icon-256.png")
OUT_AI = os.path.join(HERE, "ai.png")  # 「晚柚」头像选项也一并更新

im = Image.open(SRC).convert("RGB")
w, h = im.size
side = min(w, h)
left = (w - side) // 2
top = (h - side) // 2
im = im.crop((left, top, left + side, top + side))

# 头像 / 程序图标用的 256 正方形 PNG
im.resize((256, 256), Image.LANCZOS).save(OUT_PNG, "PNG")
# 「晚柚」头像选项用大一点的版本
im.resize((512, 512), Image.LANCZOS).save(OUT_AI, "PNG")

# 多尺寸 ICO（Windows 桌面/任务栏各取所需）
# Pillow 13 里 append_images 对 ICO 不生效，用 sizes 参数一次性写入全部尺寸
sizes = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
base = im.resize((256, 256), Image.LANCZOS)
base.save(OUT_ICO, "ICO", sizes=sizes)

print("saved:", OUT_ICO)
print("saved:", OUT_PNG)
print("saved:", OUT_AI)

"""Compose the final cover from an original StackBoard screenshot."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parents[2]
SIZE = (1920, 1080)
FONT = Path("/System/Library/Fonts/HelveticaNeue.ttc")


def font(size, index=0):
    return ImageFont.truetype(str(FONT), size, index=index)


def brand(draw, x, y):
    draw.rounded_rectangle((x, y, x + 62, y + 62), radius=17, fill="#16201e")
    for dx, dy, width, color in [
        (21, 12, 29, "#7fd6c2"),
        (15, 24, 32, "#3aa892"),
        (12, 36, 28, "#1f7a69"),
    ]:
        draw.rounded_rectangle((x + dx, y + dy, x + dx + width, y + dy + 13), radius=5, fill=color)


def compose():
    image = Image.new("RGBA", SIZE, "#eef1e9")
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((40, 40, 1880, 1040), radius=42, fill="#f6f7f0", outline="#dce5d8", width=2)
    draw.rounded_rectangle((546, 76, 1841, 1004), radius=30, fill="#e7eee3")
    brand(draw, 102, 394)
    draw.text((97, 478), "StackBoard", font=font(80, 1), fill="#162820")
    draw.multiline_text((102, 591), "Project management\nand team collaboration", font=font(34), spacing=14, fill="#40594d")
    screenshot = Image.open(ROOT / "public/screenshots/desktop/stack-board-05-kanban-board.png")
    screenshot = ImageOps.contain(screenshot.convert("RGBA"), (1232, 836), Image.Resampling.LANCZOS)
    x, y = 577, (SIZE[1] - screenshot.height) // 2
    shadow = Image.new("RGBA", SIZE)
    ImageDraw.Draw(shadow).rounded_rectangle(
        (x - 4, y + 11, x + screenshot.width + 4, y + screenshot.height + 20), radius=20, fill=(29, 56, 46, 42)
    )
    image.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(20)))
    mask = Image.new("L", screenshot.size)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, screenshot.width - 1, screenshot.height - 1), radius=16, fill=255)
    image.paste(screenshot, (x, y), mask)
    ImageDraw.Draw(image).rounded_rectangle(
        (x, y, x + screenshot.width - 1, y + screenshot.height - 1), radius=16, outline="#cad7ce", width=2
    )
    image.convert("RGB").save(ROOT / "public/cover/stack-board-cover.webp", quality=91, method=6)


if __name__ == "__main__":
    compose()

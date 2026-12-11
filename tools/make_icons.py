"""Draws the Charioteer toolbar icons: a chariot wheel on indigo.

Run from the s1-assignment folder:   python tools/make_icons.py
"""
import math
from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "charioteer" / "icons"
INDIGO = (31, 36, 69, 255)
TURMERIC = (232, 174, 47, 255)
SCALE = 8  # draw large, then shrink, for smooth edges


def wheel(size: int) -> Image.Image:
    big = size * SCALE
    img = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, big - 1, big - 1], radius=int(big * 0.22), fill=INDIGO)

    c = big / 2
    small = size <= 16
    rim_r = big * (0.36 if small else 0.34)
    rim_w = big * (0.11 if small else 0.075)
    spoke_w = big * (0.09 if small else 0.045)
    spokes = 4 if small else 8
    hub_r = big * (0.09 if small else 0.075)

    d.ellipse([c - rim_r, c - rim_r, c + rim_r, c + rim_r], outline=TURMERIC, width=int(rim_w))
    for i in range(spokes):
        a = math.pi * 2 * i / spokes + (math.pi / 4 if small else 0)
        x, y = c + math.cos(a) * rim_r * 0.95, c + math.sin(a) * rim_r * 0.95
        d.line([c, c, x, y], fill=TURMERIC, width=int(spoke_w))
    d.ellipse([c - hub_r, c - hub_r, c + hub_r, c + hub_r], fill=TURMERIC)
    return img.resize((size, size), Image.LANCZOS)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for s in (16, 32, 48, 128):
        wheel(s).save(OUT / f"icon{s}.png")
        print("wrote", OUT / f"icon{s}.png")

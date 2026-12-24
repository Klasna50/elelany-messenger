#!/usr/bin/env python3
"""Draws the iPhone and Android icons and launch pictures. Needs Pillow.
Same art as build/make_icon.py, but edge to edge: both systems cut the corners.
Run from the repository root: python3 build/make_mobile_icons.py"""
from pathlib import Path
from PIL import Image, ImageDraw

TOP, BOTTOM, CREAM = (253, 186, 116), (234, 88, 12), (255, 247, 237)
ANDROID = Path("android/app/src/main/res")
IOS = Path("ios/App/App/Assets.xcassets")
S = 2048


def gradient(size):
    strip = Image.new("RGB", (1, size))
    for y in range(size):
        f = y / size
        strip.putpixel((0, y), tuple(round(a + (b - a) * f) for a, b in zip(TOP, BOTTOM)))
    return strip.resize((size, size))


def draw_e(image, scale):
    """The white E, `scale` times its size in the desktop icon."""
    h, w, t = (int(v * scale) for v in (940, 660, 184))
    x, y = (S - w) // 2, (S - h) // 2
    draw = ImageDraw.Draw(image)
    for left, top, width, height in [
        (x, y, t, h), (x, y, w, t), (x, y + h - t, w, t), (x, (S - t) // 2, int(w * 0.82), t),
    ]:
        draw.rectangle([left, top, left + width - 1, top + height - 1], fill="white")


def cut(image, radius):
    mask = Image.new("L", (S, S))
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius, fill=255)
    image = image.convert("RGBA")
    image.putalpha(mask)
    return image


def save(image, path, size):
    path.parent.mkdir(parents=True, exist_ok=True)
    image.resize((size, size), Image.LANCZOS).save(path)


full = gradient(S)
draw_e(full, 1.15)
save(full, IOS / "AppIcon.appiconset/AppIcon-512@2x.png", 1024)

# Android shows the middle two thirds of this layer, over ic_launcher_background.
front = Image.new("RGBA", (S, S))
draw_e(front, 0.8)

rounded, circle = cut(full, 460), cut(full, S // 2)
for name, scale in [("mdpi", 1), ("hdpi", 1.5), ("xhdpi", 2), ("xxhdpi", 3), ("xxxhdpi", 4)]:
    folder = ANDROID / f"mipmap-{name}"
    save(rounded, folder / "ic_launcher.png", int(48 * scale))
    save(circle, folder / "ic_launcher_round.png", int(48 * scale))
    save(front, folder / "ic_launcher_foreground.png", int(108 * scale))

# Launch pictures: the icon on the app's cream background.
icon = rounded.resize((S // 2, S // 2), Image.LANCZOS)
launch = Image.new("RGBA", (S, S))
launch.paste(icon, (S // 4, S // 4), icon)
save(launch, ANDROID / "drawable-nodpi/splash_icon.png", 1152)
page = Image.new("RGB", (2732, 2732), CREAM)
icon = rounded.resize((420, 420), Image.LANCZOS)
page.paste(icon, ((2732 - 420) // 2, (2732 - 420) // 2), icon)
page.save(IOS / "Splash.imageset/splash.png")

"""Small copies of the built-in stickers for the phone's picker, which shows them at 66 points.
Run it again after adding a sticker: python3 build/make_small_stickers.py"""
from pathlib import Path
from PIL import Image

stickers = Path(__file__).parent.parent / "src/assets/stickers"
for source in sorted(stickers.glob("*.png")):
    picture = Image.open(source).convert("RGBA")
    picture.thumbnail((204, 204), Image.LANCZOS)
    picture.save(stickers / "small" / f"{source.stem}.webp", quality=84, method=6)

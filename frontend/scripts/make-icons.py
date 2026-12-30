"""Draw the CampusCircle icons and splash screens for Android, iPhone and the web.

Run from the repo root:  .venv/bin/python frontend/scripts/make-icons.py
Overwrites the images in frontend/android, frontend/ios and frontend/public (committed). Needs Pillow.

Design: a white open book (the logo in the site header) inside a circle, on the
header's indigo-to-purple gradient, with one amber dot on the circle.
"""
from pathlib import Path

from PIL import Image, ImageDraw

FRONTEND = Path(__file__).resolve().parents[1]
RES = FRONTEND / "android" / "app" / "src" / "main" / "res"
TOP, BOTTOM = (79, 70, 229), (147, 51, 234)  # Tailwind indigo-600, purple-600
WHITE, AMBER = (255, 255, 255, 255), (251, 191, 36, 255)
CLEAR = (0, 0, 0, 0)
DENSITIES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}
SS = 4  # draw larger, then shrink, for smooth edges


def gradient(w, h):
    """Diagonal gradient, top left to bottom right."""
    small = Image.new("RGB", (64, 64))
    for y in range(64):
        for x in range(64):
            t = (x + y) / 126
            small.putpixel((x, y), tuple(round(a + (b - a) * t) for a, b in zip(TOP, BOTTOM)))
    return small.resize((w, h), Image.BICUBIC).convert("RGBA")


def curve(p0, p1, p2, steps=40):
    """Points on a quadratic curve."""
    return [
        tuple((1 - t) ** 2 * a + 2 * t * (1 - t) * b + t * t * c for a, b, c in zip(p0, p1, p2))
        for t in (i / steps for i in range(steps + 1))
    ]


def mark(size, accent=AMBER):
    """The logo on a transparent square; the circle fills the square."""
    s = size * SS
    img = Image.new("RGBA", (s, s), CLEAR)
    d = ImageDraw.Draw(img)

    def px(points):
        return [(x * s / 100, y * s / 100) for x, y in points]

    d.ellipse(px([(5, 5), (95, 95)]), outline=WHITE, width=round(s * 0.065))
    for side in (-1, 1):  # two pages, mirrored around the spine
        def at(x, y):
            return (50 + side * x, y)
        page = curve(at(2, 38), at(13, 28), at(29, 32)) + curve(at(29, 66), at(13, 62), at(2, 72))
        d.polygon(px(page), fill=WHITE)
    # Accent dot on the circle, with a clear gap around it
    cx, cy = 50 + 41.75 * 0.7071, 50 - 41.75 * 0.7071
    d.ellipse(px([(cx - 12, cy - 12), (cx + 12, cy + 12)]), fill=CLEAR)
    d.ellipse(px([(cx - 8, cy - 8), (cx + 8, cy + 8)]), fill=accent)
    return img.resize((size, size), Image.LANCZOS)


def centred(canvas, logo):
    w, h = canvas.size
    canvas.alpha_composite(logo, ((w - logo.width) // 2, (h - logo.height) // 2))
    return canvas


def masked(size, radius):
    """Finished icon for Android 7 and older, which doesn't shape icons itself."""
    img = centred(gradient(size, size), mark(round(size * 0.68)))
    big = size * SS
    mask = Image.new("L", (big, big), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, big - 1, big - 1), radius * big, fill=255)
    img.putalpha(mask.resize((size, size), Image.LANCZOS))
    return img


for name, k in DENSITIES.items():
    out = RES / f"mipmap-{name}"
    icon, layer = round(48 * k), round(108 * k)
    masked(icon, 0.22).save(out / "ic_launcher.png")
    masked(icon, 0.5).save(out / "ic_launcher_round.png")
    # Phones crop the 108dp layers to their own shape; only the middle 66dp is always visible.
    logo = round(56 * k)
    centred(Image.new("RGBA", (layer, layer), CLEAR), mark(logo)).save(out / "ic_launcher_foreground.png")
    centred(Image.new("RGBA", (layer, layer), CLEAR), mark(logo, WHITE)).save(out / "ic_launcher_monochrome.png")
    gradient(layer, layer).convert("RGB").save(out / "ic_launcher_background.png")

for path in sorted(RES.glob("drawable*/splash.png")):
    with Image.open(path) as old:
        w, h = old.size
    centred(gradient(w, h), mark(round(min(w, h) * 0.36))).convert("RGB").save(path)

# iPhone shapes the icon itself and needs it full-bleed, without transparency
assets = FRONTEND / "ios" / "App" / "App" / "Assets.xcassets"
centred(gradient(1024, 1024), mark(660)).convert("RGB").save(assets / "AppIcon.appiconset" / "AppIcon-512@2x.png")
splash = centred(gradient(2732, 2732), mark(560)).convert("RGB")
for path in sorted((assets / "Splash.imageset").glob("splash-*.png")):
    splash.save(path)

public = FRONTEND / "public"
for size in (192, 512):
    masked(size, 0.22).save(public / f"logo{size}.png")
masked(256, 0.22).save(public / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])

print("Icons and splash screens written to", FRONTEND)

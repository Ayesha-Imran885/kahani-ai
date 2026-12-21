import base64
import hashlib
import io
import math
import os
import textwrap
import time
import urllib.parse
from pathlib import Path
from typing import Any

import requests
from PIL import Image, ImageDraw, ImageFilter, ImageFont

import database

BASE_DIR = Path(__file__).resolve().parent
IS_VERCEL = bool(os.getenv("VERCEL"))
GENERATED_ROOT = (
    Path("/tmp/generated_stories") if IS_VERCEL else (BASE_DIR.parent / "generated_stories")
)
IMAGES_DIR = GENERATED_ROOT / "images"
IMAGES_DIR.mkdir(parents=True, exist_ok=True)


def _prompt_hash(prompt: str, page_number: int = 1) -> str:
    normalized = f"p{page_number}:{' '.join(prompt.strip().lower().split())}"
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()[:16]


def _to_inline_data_url(img_bytes: bytes) -> str:
    img = Image.open(io.BytesIO(img_bytes)).convert("RGB")
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=84, optimize=True)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/jpeg;base64,{b64}"


def _load_font(size: int, bold: bool = False) -> ImageFont.ImageFont:
    candidates = [
        r"C:\Windows\Fonts\segoeuib.ttf" if bold else r"C:\Windows\Fonts\segoeui.ttf",
        r"C:\Windows\Fonts\arialbd.ttf" if bold else r"C:\Windows\Fonts\arial.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
        if bold
        else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ]
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size)
            except OSError:
                pass
    return ImageFont.load_default()


def _try_huggingface(prompt: str, token: str) -> bytes:
    model = os.getenv("HF_IMAGE_MODEL", "black-forest-labs/FLUX.1-schnell").strip()
    url = f"https://router.huggingface.co/hf-inference/models/{model}"
    headers = {"Authorization": f"Bearer {token}", "Accept": "image/png"}
    resp = requests.post(url, headers=headers, json={"inputs": prompt}, timeout=16)
    if resp.status_code != 200:
        raise RuntimeError(f"HF HTTP {resp.status_code}")
    img = Image.open(io.BytesIO(resp.content)).convert("RGB")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _try_pollinations(prompt: str, seed: int) -> bytes:
    encoded = urllib.parse.quote(prompt, safe="")
    url = (
        f"https://image.pollinations.ai/prompt/{encoded}"
        f"?width=640&height=420&nologo=true&seed={seed}"
    )
    resp = requests.get(
        url,
        timeout=7,
        headers={"User-Agent": "KahaniAI-PDC-Project/2.0"},
    )
    if resp.status_code != 200:
        raise RuntimeError(f"Pollinations HTTP {resp.status_code}")
    img = Image.open(io.BytesIO(resp.content)).convert("RGB")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _draw_gradient(draw: ImageDraw.ImageDraw, w: int, h: int, top_c: tuple, bot_c: tuple) -> None:
    for y in range(h):
        t = y / (h - 1)
        r = int(top_c[0] * (1 - t) + bot_c[0] * t)
        g = int(top_c[1] * (1 - t) + bot_c[1] * t)
        b = int(top_c[2] * (1 - t) + bot_c[2] * t)
        draw.line([(0, y), (w, y)], fill=(r, g, b))


def _draw_clouds(draw: ImageDraw.ImageDraw, positions: list[tuple[int, int, int]], color=(255, 255, 255)) -> None:
    for cx, cy, cw in positions:
        draw.ellipse([cx - cw // 2, cy - 30, cx + cw // 2, cy + 32], fill=color)
        draw.ellipse([cx - cw // 3, cy - 58, cx + cw // 4, cy + 16], fill=color)
        draw.ellipse([cx - cw // 8, cy - 48, cx + cw // 2 - 12, cy + 18], fill=color)


def _draw_stars(draw: ImageDraw.ImageDraw, w: int, h: int, seed_val: int, count: int = 44) -> None:
    for i in range(count):
        sx = (seed_val * (i + 7) * 37 + i * 97) % (w - 80) + 40
        sy = (seed_val * (i + 3) * 19 + i * 53) % int(h * 0.56) + 24
        sr = 2 + (i % 4)
        draw.ellipse([sx - sr, sy - sr, sx + sr, sy + sr], fill=(255, 248, 205))


def _draw_child_character(
    draw: ImageDraw.ImageDraw,
    cx: int,
    cy: int,
    shirt_color=(255, 201, 60),
    scale: float = 1.0,
) -> None:
    s = scale
    # Shadow
    draw.ellipse([cx - 38 * s, cy + 72 * s, cx + 38 * s, cy + 92 * s], fill=(40, 80, 60))
    # Legs
    draw.rounded_rectangle([cx - 20 * s, cy + 38 * s, cx - 4 * s, cy + 80 * s], radius=6, fill=(58, 86, 152))
    draw.rounded_rectangle([cx + 4 * s, cy + 38 * s, cx + 20 * s, cy + 80 * s], radius=6, fill=(58, 86, 152))
    # Body / sweater
    draw.rounded_rectangle(
        [cx - 30 * s, cy - 12 * s, cx + 30 * s, cy + 46 * s],
        radius=int(18 * s),
        fill=shirt_color,
        outline=(54, 42, 92),
        width=4,
    )
    # Arms
    draw.line([(cx - 28 * s, cy + 2 * s), (cx - 52 * s, cy + 26 * s)], fill=shirt_color, width=int(12 * s))
    draw.line([(cx + 28 * s, cy + 2 * s), (cx + 56 * s, cy - 16 * s)], fill=shirt_color, width=int(12 * s))
    # Head
    draw.ellipse(
        [cx - 28 * s, cy - 68 * s, cx + 28 * s, cy - 12 * s],
        fill=(255, 222, 192),
        outline=(54, 42, 92),
        width=4,
    )
    # Hair cap
    draw.pieslice(
        [cx - 30 * s, cy - 72 * s, cx + 30 * s, cy - 22 * s],
        start=180,
        end=360,
        fill=(68, 44, 34),
    )
    # Eyes & smile
    draw.ellipse([cx - 13 * s, cy - 44 * s, cx - 6 * s, cy - 37 * s], fill=(40, 32, 68))
    draw.ellipse([cx + 6 * s, cy - 44 * s, cx + 13 * s, cy - 37 * s], fill=(40, 32, 68))
    draw.arc([cx - 12 * s, cy - 34 * s, cx + 12 * s, cy - 20 * s], start=15, end=165, fill=(180, 68, 82), width=3)


def _pick_scene_id(prompt: str, page_number: int) -> int:
    """
    Guarantees every page_number in a story receives a visually distinct scene,
    influenced by prompt keywords while rotating cleanly across 8 unique scenes.
    """
    low = prompt.lower()
    keyword_map = [
        (["kite", "park", "wind", "fly"], 1),
        (["moon", "window", "star", "night", "sleep", "bed"], 2),
        (["tree", "fruit", "bird", "nest", "forest", "wood"], 3),
        (["boat", "sea", "ocean", "sail", "river", "water"], 4),
        (["lantern", "sunset", "evening", "celebrat", "family", "parent"], 5),
        (["balloon", "cloud", "float", "adventure", "castle"], 6),
        (["rainbow", "bunny", "fox", "rabbit", "animal", "meadow"], 7),
        (["garden", "flower", "butterfl", "morning", "sun"], 0),
    ]
    matched = None
    for words, sid in keyword_map:
        if any(w in low for w in words):
            matched = sid
            break

    # Combine page_number offset so consecutive pages NEVER look identical
    if matched is not None and page_number == 1:
        return matched
    if matched is not None:
        return (matched + (page_number - 1)) % 8
    return (page_number - 1) % 8


def _render_local_storybook_art(prompt: str, page_number: int) -> bytes:
    """
    Rich 8-scene local Pillow Storybook Illustrator.
    Draws a distinct, colorful 2x anti-aliased storybook illustration per page so
    every page looks unique even when external AI image services return 503.
    """
    w, h = 1280, 840
    img = Image.new("RGB", (w, h), (150, 210, 255))
    draw = ImageDraw.Draw(img)
    seed_val = int(_prompt_hash(prompt, page_number)[:6], 16)
    scene_id = _pick_scene_id(prompt, page_number)

    if scene_id == 0:
        # SCENE 0: Sunny Flower Garden & Butterflies
        _draw_gradient(draw, w, h, (118, 206, 255), (255, 246, 208))
        draw.ellipse([1010, 62, 1170, 222], fill=(255, 218, 72))
        _draw_clouds(draw, [(260, 140, 200), (680, 110, 180)])
        draw.ellipse([-160, 470, 880, 1020], fill=(104, 204, 126))
        draw.ellipse([420, 440, 1440, 1040], fill=(74, 176, 106))
        # White garden fence
        for fx in range(80, 1220, 90):
            draw.rounded_rectangle([fx, 510, fx + 24, 620], radius=6, fill=(255, 252, 244), outline=(186, 174, 152), width=3)
        draw.rectangle([60, 540, 1220, 556], fill=(255, 252, 244))
        draw.rectangle([60, 588, 1220, 604], fill=(255, 252, 244))
        # Flowers
        flower_colors = [(255, 107, 139), (255, 201, 60), (155, 107, 255), (255, 146, 84)]
        for i, fx in enumerate([160, 290, 430, 860, 990, 1120]):
            fy = 640 + (i % 2) * 32
            draw.line([(fx, fy), (fx, fy + 58)], fill=(42, 128, 72), width=7)
            c = flower_colors[i % len(flower_colors)]
            for ang in range(0, 360, 60):
                px = fx + int(20 * math.cos(math.radians(ang)))
                py = fy + int(20 * math.sin(math.radians(ang)))
                draw.ellipse([px - 14, py - 14, px + 14, py + 14], fill=c)
            draw.ellipse([fx - 11, fy - 11, fx + 11, fy + 11], fill=(255, 224, 92))
        # Butterflies
        for bx, by, bc in [(360, 310, (255, 122, 168)), (890, 270, (146, 114, 255)), (760, 370, (255, 198, 66))]:
            draw.ellipse([bx - 36, by - 26, bx, by + 10], fill=bc)
            draw.ellipse([bx, by - 26, bx + 36, by + 10], fill=bc)
            draw.ellipse([bx - 24, by + 2, bx, by + 26], fill=bc)
            draw.ellipse([bx, by + 2, bx + 24, by + 26], fill=bc)
            draw.line([(bx, by - 18), (bx, by + 24)], fill=(54, 42, 92), width=5)
        _draw_child_character(draw, 630, 585, shirt_color=(255, 201, 60), scale=1.15)
        scene_badge = "Sunny Garden"

    elif scene_id == 1:
        # SCENE 1: Flying a Star Kite in the Park
        _draw_gradient(draw, w, h, (92, 186, 255), (218, 246, 255))
        _draw_clouds(draw, [(220, 150, 210), (760, 130, 240), (1080, 210, 170)])
        draw.ellipse([-200, 520, 960, 1080], fill=(116, 208, 124))
        draw.ellipse([380, 490, 1460, 1080], fill=(72, 176, 102))
        # Big colorful diamond kite in sky
        kx, ky = 880, 210
        draw.polygon([(kx, ky - 88), (kx + 72, ky), (kx, ky + 96), (kx - 72, ky)], fill=(255, 98, 136), outline=(54, 42, 92))
        draw.polygon([(kx, ky - 88), (kx + 72, ky), (kx, ky)], fill=(255, 208, 64))
        draw.polygon([(kx, ky), (kx - 72, ky), (kx, ky + 96)], fill=(96, 196, 255))
        # Kite string & bows
        draw.line([(kx, ky + 96), (520, 570)], fill=(255, 255, 255), width=4)
        for step, (tx, ty) in enumerate([(820, 345), (760, 415), (705, 470)]):
            c = [(255, 208, 64), (155, 107, 255), (255, 107, 139)][step]
            draw.polygon([(tx - 16, ty - 10), (tx, ty), (tx - 16, ty + 10)], fill=c)
            draw.polygon([(tx + 16, ty - 10), (tx, ty), (tx + 16, ty + 10)], fill=c)
        # Two friends in the park
        _draw_child_character(draw, 465, 585, shirt_color=(255, 114, 146), scale=1.12)
        _draw_child_character(draw, 330, 600, shirt_color=(98, 194, 255), scale=1.0)
        scene_badge = "Park Kite Adventure"

    elif scene_id == 2:
        # SCENE 2: Starry Night Window & Glowing Crescent Moon
        _draw_gradient(draw, w, h, (28, 22, 86), (82, 58, 158))
        _draw_stars(draw, w, h, seed_val, count=56)
        # Glowing moon
        glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        gdraw = ImageDraw.Draw(glow)
        gdraw.ellipse([780, 90, 1060, 370], fill=(255, 238, 168, 140))
        glow = glow.filter(ImageFilter.GaussianBlur(radius=34))
        img = Image.alpha_composite(img.convert("RGBA"), glow).convert("RGB")
        draw = ImageDraw.Draw(img)
        draw.ellipse([840, 145, 1000, 305], fill=(255, 242, 186))
        draw.ellipse([885, 132, 1030, 276], fill=(44, 34, 110))
        # Shooting star
        draw.line([(240, 160), (470, 240)], fill=(255, 244, 194), width=6)
        draw.ellipse([458, 228, 484, 254], fill=(255, 220, 88))
        # Distant dark hills & cozy window frame
        draw.ellipse([-140, 560, 900, 960], fill=(42, 54, 104))
        draw.ellipse([440, 540, 1440, 960], fill=(32, 42, 86))
        # Wooden window arch silhouette
        draw.rectangle([0, 0, 145, h], fill=(74, 48, 92))
        draw.rectangle([w - 145, 0, w, h], fill=(74, 48, 92))
        draw.rectangle([0, 0, w, 65], fill=(74, 48, 92))
        draw.rectangle([120, 620, w - 120, h], fill=(122, 84, 62))
        # Friendly glowing star near window
        sx, sy = 440, 420
        draw.polygon(
            [
                (sx, sy - 64), (sx + 18, sy - 18), (sx + 66, sy - 14),
                (sx + 28, sy + 16), (sx + 40, sy + 64), (sx, sy + 36),
                (sx - 40, sy + 64), (sx - 28, sy + 16), (sx - 66, sy - 14), (sx - 18, sy - 18),
            ],
            fill=(255, 208, 64),
            outline=(54, 42, 92),
        )
        _draw_child_character(draw, 690, 565, shirt_color=(158, 124, 255), scale=1.1)
        scene_badge = "Starry Night Wish"

    elif scene_id == 3:
        # SCENE 3: Magical Sharing Tree & Singing Birds
        _draw_gradient(draw, w, h, (148, 226, 214), (242, 252, 232))
        _draw_clouds(draw, [(220, 130, 180), (1040, 140, 200)])
        draw.ellipse([-200, 540, 1480, 1080], fill=(98, 198, 120))
        # Giant tree trunk
        draw.polygon([(575, 650), (605, 360), (675, 360), (705, 650)], fill=(134, 88, 56))
        draw.line([(615, 420), (470, 320)], fill=(134, 88, 56), width=26)
        draw.line([(665, 410), (810, 310)], fill=(134, 88, 56), width=26)
        # Lush canopy
        for tx, ty, tr, tc in [
            (640, 260, 185, (56, 166, 98)),
            (465, 310, 145, (72, 186, 112)),
            (815, 310, 145, (72, 186, 112)),
            (560, 210, 130, (92, 202, 126)),
            (725, 220, 130, (92, 202, 126)),
        ]:
            draw.ellipse([tx - tr, ty - tr, tx + tr, ty + tr], fill=tc)
        # Glowing apples / fruits on tree
        for ax, ay in [(470, 300), (570, 220), (675, 255), (780, 290), (615, 330), (735, 345)]:
            draw.ellipse([ax - 18, ay - 18, ax + 18, ay + 18], fill=(255, 102, 108))
            draw.ellipse([ax - 8, ay - 10, ax, ay - 2], fill=(255, 210, 210))
        # Cute bluebirds
        for bx, by in [(375, 215), (905, 225)]:
            draw.ellipse([bx - 28, by - 18, bx + 28, by + 18], fill=(78, 168, 255))
            draw.polygon([(bx + 24, by - 4), (bx + 42, by + 2), (bx + 24, by + 8)], fill=(255, 198, 62))
            draw.ellipse([bx + 8, by - 10, bx + 16, by - 2], fill=(32, 32, 64))
        _draw_child_character(draw, 440, 595, shirt_color=(255, 201, 60), scale=1.08)
        _draw_child_character(draw, 845, 595, shirt_color=(255, 126, 156), scale=1.05)
        scene_badge = "The Sharing Tree"

    elif scene_id == 4:
        # SCENE 4: Brave Sailboat on the Shimmering Blue Sea
        _draw_gradient(draw, w, h, (112, 198, 255), (255, 232, 194))
        draw.ellipse([160, 82, 300, 222], fill=(255, 218, 82))
        _draw_clouds(draw, [(580, 120, 210), (1020, 155, 190)])
        # Ocean waves
        draw.rectangle([0, 470, w, h], fill=(34, 134, 212))
        for row_y, col in [(500, (56, 158, 232)), (575, (28, 118, 196)), (650, (44, 146, 224))]:
            for wx in range(-40, w + 80, 140):
                draw.ellipse([wx, row_y, wx + 160, row_y + 70], fill=col)
        # Wooden sailboat
        draw.polygon([(440, 500), (850, 500), (775, 610), (515, 610)], fill=(176, 108, 62), outline=(74, 46, 30))
        draw.rectangle([634, 210, 652, 505], fill=(116, 74, 46))
        draw.polygon([(654, 220), (835, 470), (654, 470)], fill=(255, 250, 240), outline=(54, 42, 92))
        draw.polygon([(632, 255), (495, 470), (632, 470)], fill=(255, 108, 136), outline=(54, 42, 92))
        # Cute flag
        draw.polygon([(652, 210), (725, 228), (652, 246)], fill=(255, 208, 64))
        _draw_child_character(draw, 575, 472, shirt_color=(255, 201, 60), scale=0.92)
        scene_badge = "Ocean Voyage"

    elif scene_id == 5:
        # SCENE 5: Sunset Lantern Celebration
        _draw_gradient(draw, w, h, (92, 62, 162), (255, 174, 136))
        _draw_stars(draw, w, h, seed_val, count=26)
        draw.ellipse([-160, 520, 1440, 1080], fill=(74, 142, 106))
        # String of glowing lanterns
        draw.arc([80, 110, 1200, 360], start=10, end=170, fill=(58, 42, 92), width=5)
        l_colors = [(255, 214, 72), (255, 118, 148), (112, 224, 188), (255, 164, 86), (176, 138, 255)]
        for i, lx in enumerate([230, 420, 640, 860, 1050]):
            ly = 230 + int(68 * math.sin(math.pi * (i + 1) / 6))
            lc = l_colors[i % len(l_colors)]
            draw.ellipse([lx - 38, ly - 48, lx + 38, ly + 48], fill=lc, outline=(68, 44, 96), width=4)
            draw.rectangle([lx - 18, ly - 56, lx + 18, ly - 44], fill=(68, 44, 96))
            draw.rectangle([lx - 14, ly + 44, lx + 14, ly + 56], fill=(68, 44, 96))
        # Cozy village house in background
        draw.rounded_rectangle([850, 430, 1120, 620], radius=14, fill=(255, 240, 218), outline=(72, 54, 112), width=5)
        draw.polygon([(825, 435), (985, 325), (1145, 435)], fill=(122, 77, 224))
        draw.rounded_rectangle([945, 520, 1025, 620], radius=24, fill=(138, 92, 62))
        draw.ellipse([885, 470, 935, 520], fill=(255, 224, 112))
        draw.ellipse([1035, 470, 1085, 520], fill=(255, 224, 112))
        _draw_child_character(draw, 440, 585, shirt_color=(255, 208, 68), scale=1.12)
        _draw_child_character(draw, 610, 595, shirt_color=(104, 212, 176), scale=1.05)
        scene_badge = "Lantern Celebration"

    elif scene_id == 6:
        # SCENE 6: Hot Air Balloon Above Pastel Clouds
        _draw_gradient(draw, w, h, (78, 126, 224), (255, 214, 232))
        _draw_stars(draw, w, h, seed_val, count=22)
        # Distant mountains
        draw.polygon([(0, 680), (260, 460), (540, 680)], fill=(116, 134, 198))
        draw.polygon([(380, 680), (740, 420), (1080, 680)], fill=(96, 116, 182))
        draw.polygon([(820, 680), (1140, 470), (1400, 680)], fill=(116, 134, 198))
        _draw_clouds(draw, [(220, 620, 320), (640, 650, 360), (1060, 610, 310)], color=(255, 250, 255))
        # Giant colorful hot air balloon
        bx, by = 640, 290
        draw.ellipse([bx - 165, by - 185, bx + 165, by + 155], fill=(255, 108, 142), outline=(54, 42, 92), width=5)
        draw.ellipse([bx - 95, by - 185, bx + 95, by + 155], fill=(255, 208, 68))
        draw.ellipse([bx - 36, by - 185, bx + 36, by + 155], fill=(104, 204, 255))
        # Ropes & basket
        draw.line([(bx - 60, by + 145), (bx - 42, by + 235)], fill=(92, 62, 42), width=5)
        draw.line([(bx + 60, by + 145), (bx + 42, by + 235)], fill=(92, 62, 42), width=5)
        draw.rounded_rectangle([bx - 56, by + 230, bx + 56, by + 306], radius=14, fill=(176, 116, 68), outline=(74, 46, 30), width=5)
        # Smiling child waving from basket
        draw.ellipse([bx - 22, by + 190, bx + 22, by + 234], fill=(255, 222, 192), outline=(54, 42, 92), width=4)
        draw.pieslice([bx - 24, by + 186, bx + 24, by + 220], start=180, end=360, fill=(68, 44, 34))
        scene_badge = "Sky Balloon Journey"

    else:
        # SCENE 7: Rainbow Meadow & Friendly Bunny
        _draw_gradient(draw, w, h, (132, 214, 255), (242, 252, 255))
        # Big Pastel Rainbow Arch
        rb_colors = [
            (255, 108, 128), (255, 168, 86), (255, 224, 88),
            (108, 214, 146), (98, 184, 255), (168, 126, 255),
        ]
        for idx, rc in enumerate(rb_colors):
            pad = idx * 24
            draw.arc([120 + pad, 110 + pad, 1160 - pad, 1050 - pad], start=180, end=360, fill=rc, width=24)
        _draw_clouds(draw, [(190, 500, 210), (1090, 500, 210)])
        draw.ellipse([-160, 510, 920, 1060], fill=(108, 206, 128))
        draw.ellipse([380, 490, 1460, 1060], fill=(78, 182, 108))
        # Cute cartoon bunny
        rx, ry = 820, 595
        draw.ellipse([rx - 22, ry - 96, rx - 4, ry - 30], fill=(255, 252, 248), outline=(54, 42, 92), width=4)
        draw.ellipse([rx + 4, ry - 96, rx + 22, ry - 30], fill=(255, 252, 248), outline=(54, 42, 92), width=4)
        draw.ellipse([rx - 34, ry - 48, rx + 34, ry + 12], fill=(255, 252, 248), outline=(54, 42, 92), width=4)
        draw.ellipse([rx - 44, ry + 4, rx + 44, ry + 78], fill=(255, 252, 248), outline=(54, 42, 92), width=4)
        draw.ellipse([rx - 14, ry - 26, rx - 6, ry - 18], fill=(42, 34, 68))
        draw.ellipse([rx + 6, ry - 26, rx + 14, ry - 18], fill=(42, 34, 68))
        draw.ellipse([rx - 5, ry - 14, rx + 5, ry - 6], fill=(255, 134, 158))
        _draw_child_character(draw, 500, 580, shirt_color=(168, 124, 255), scale=1.12)
        scene_badge = "Rainbow Meadow"

    # Bottom caption pill showing scene summary
    pill_box = [64, h - 138, w - 64, h - 34]
    overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    odraw = ImageDraw.Draw(overlay)
    odraw.rounded_rectangle(pill_box, radius=28, fill=(26, 20, 54, 182))
    img = Image.alpha_composite(img.convert("RGBA"), overlay).convert("RGB")
    draw = ImageDraw.Draw(img)

    title_font = _load_font(26, bold=True)
    body_font = _load_font(21, bold=False)
    short_scene = prompt.split(", children's storybook")[0].strip()
    wrapped = textwrap.shorten(short_scene, width=92, placeholder="...")
    draw.text(
        (98, h - 122),
        f"Page {page_number}  •  {scene_badge}",
        fill=(255, 218, 82),
        font=title_font,
    )
    draw.text((98, h - 80), wrapped, fill=(248, 245, 255), font=body_font)

    # Anti-aliased downsample to 640x420 (releases GIL in Pillow C backend)
    final_img = img.resize((640, 420), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    final_img.save(buf, format="PNG", optimize=True)
    return buf.getvalue()


def generate_page_image(
    prompt: str,
    page_number: int,
    use_cache: bool = True,
    save_to_cache: bool = True,
    max_retries: int = 2,
    force_local_fallback: bool = False,
) -> dict[str, Any]:
    """
    Generates a unique illustration for a story page with:
      1. SQLite + Disk Cache lookup (when use_cache=True)
      2. Primary provider: Hugging Face (if HF_API_TOKEN set) or Pollinations AI (free)
      3. Fault tolerance: automatic retry + 8-scene Pillow Storybook Illustrator fallback
    """
    started = time.perf_counter()
    p_hash = _prompt_hash(prompt, page_number=page_number)
    filename = f"img_{p_hash}.png"
    local_path = IMAGES_DIR / filename
    image_url = f"/generated/images/{filename}"

    if use_cache:
        cached = database.get_cached_image(p_hash)
        if cached:
            elapsed = round(time.perf_counter() - started, 4)
            return {
                "page_number": page_number,
                "prompt_hash": p_hash,
                "imageUrl": cached["image_url"],
                "localPath": cached["file_path"],
                "provider": f"cache ({cached['provider']})",
                "cache_hit": True,
                "retries": 0,
                "fallback_used": False,
                "duration_sec": elapsed,
            }

    hf_token = os.getenv("HF_API_TOKEN", "").strip()
    img_bytes: bytes | None = None
    provider = "pollinations"
    retries = 0
    fallback_used = False
    errors: list[str] = []

    if not force_local_fallback:
        if hf_token:
            for attempt in range(max_retries):
                try:
                    img_bytes = _try_huggingface(prompt, hf_token)
                    provider = "huggingface"
                    break
                except Exception as exc:
                    errors.append(str(exc))
                    retries += 1
                    if attempt < max_retries - 1:
                        time.sleep(0.3)

        if img_bytes is None:
            seed = (int(p_hash[:6], 16) + page_number * 31) % 100000
            for attempt in range(1):  # Single fast attempt so 503 never stalls the user
                try:
                    img_bytes = _try_pollinations(prompt, seed=seed + attempt)
                    provider = "pollinations"
                    break
                except Exception as exc:
                    errors.append(str(exc))
                    retries += 1

    if img_bytes is None:
        img_bytes = _render_local_storybook_art(prompt, page_number)
        provider = "storybook_illustrator"
        fallback_used = True

    local_path.write_bytes(img_bytes)
    if IS_VERCEL:
        image_url = _to_inline_data_url(img_bytes)

    if save_to_cache:
        database.save_cached_image(
            prompt_hash=p_hash,
            prompt=prompt,
            file_path=str(local_path),
            image_url=image_url,
            provider=provider,
        )

    elapsed = round(time.perf_counter() - started, 4)
    return {
        "page_number": page_number,
        "prompt_hash": p_hash,
        "imageUrl": image_url,
        "localPath": str(local_path),
        "provider": provider,
        "cache_hit": False,
        "retries": retries,
        "fallback_used": fallback_used,
        "errors": errors,
        "duration_sec": elapsed,
    }

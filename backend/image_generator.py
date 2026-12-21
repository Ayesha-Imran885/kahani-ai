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
GENERATED_ROOT = Path("/tmp/generated_stories") if IS_VERCEL else (BASE_DIR.parent / "generated_stories")
IMAGES_DIR = GENERATED_ROOT / "images"
IMAGES_DIR.mkdir(parents=True, exist_ok=True)


def _to_inline_data_url(img_bytes: bytes) -> str:
    img = Image.open(io.BytesIO(img_bytes)).convert("RGB")
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=82, optimize=True)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/jpeg;base64,{b64}"


def _prompt_hash(prompt: str) -> str:
    normalized = " ".join(prompt.strip().lower().split())
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()[:16]


def _load_font(size: int, bold: bool = False) -> ImageFont.ImageFont:
    candidates = [
        r"C:\Windows\Fonts\segoeuib.ttf" if bold else r"C:\Windows\Fonts\segoeui.ttf",
        r"C:\Windows\Fonts\arialbd.ttf" if bold else r"C:\Windows\Fonts\arial.ttf",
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
    resp = requests.post(url, headers=headers, json={"inputs": prompt}, timeout=20)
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
        timeout=16,
        headers={"User-Agent": "KahaniAI-PDC-Project/1.0"},
    )
    if resp.status_code != 200:
        raise RuntimeError(f"Pollinations HTTP {resp.status_code}")
    img = Image.open(io.BytesIO(resp.content)).convert("RGB")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _render_local_storybook_art(prompt: str, page_number: int) -> bytes:
    """
    Fault-tolerance local Pillow renderer.
    Renders a crisp, anti-aliased storybook illustration at 2x resolution
    so the app remains 100% functional even if external image APIs fail or rate-limit.
    """
    palettes = [
        ((130, 198, 255), (255, 240, 200), (102, 196, 128), (64, 158, 96), (255, 214, 79), False),
        ((255, 192, 168), (255, 232, 194), (118, 198, 138), (74, 156, 108), (255, 200, 92), False),
        ((62, 54, 132), (124, 96, 192), (56, 114, 102), (38, 84, 78), (255, 241, 190), True),
        ((146, 224, 216), (234, 248, 255), (108, 196, 132), (68, 156, 102), (255, 218, 96), False),
        ((92, 74, 168), (186, 134, 214), (72, 132, 112), (48, 98, 86), (255, 238, 182), True),
        ((164, 214, 255), (255, 224, 238), (114, 202, 138), (76, 164, 104), (255, 214, 86), False),
    ]
    top_c, bot_c, hill1_c, hill2_c, orb_c, is_night = palettes[(page_number - 1) % len(palettes)]

    w, h = 1280, 840
    img = Image.new("RGB", (w, h), top_c)
    draw = ImageDraw.Draw(img)

    # Smooth sky gradient
    for y in range(h):
        t = y / (h - 1)
        r = int(top_c[0] * (1 - t) + bot_c[0] * t)
        g = int(top_c[1] * (1 - t) + bot_c[1] * t)
        b = int(top_c[2] * (1 - t) + bot_c[2] * t)
        draw.line([(0, y), (w, y)], fill=(r, g, b))

    # Stars or clouds
    seed_val = int(_prompt_hash(prompt)[:6], 16)
    if is_night:
        for i in range(42):
            sx = (seed_val * (i + 7) * 37) % (w - 80) + 40
            sy = (seed_val * (i + 3) * 19) % int(h * 0.52) + 24
            sr = 2 + (i % 4)
            draw.ellipse([sx - sr, sy - sr, sx + sr, sy + sr], fill=(255, 250, 220))
    else:
        for cx, cy, cw in [(220, 160, 170), (880, 130, 200), (540, 220, 140)]:
            ox = (seed_val % 60) - 30
            draw.ellipse([cx + ox - cw // 2, cy - 35, cx + ox + cw // 2, cy + 35], fill=(255, 255, 255))
            draw.ellipse([cx + ox - cw // 3, cy - 62, cx + ox + cw // 3, cy + 16], fill=(255, 255, 255))

    # Sun or Moon glow
    ox, oy = (w - 220, 160) if page_number % 2 == 1 else (220, 165)
    glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow)
    gdraw.ellipse([ox - 120, oy - 120, ox + 120, oy + 120], fill=(orb_c[0], orb_c[1], orb_c[2], 125))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=36))
    img = Image.alpha_composite(img.convert("RGBA"), glow).convert("RGB")
    draw = ImageDraw.Draw(img)
    draw.ellipse([ox - 68, oy - 68, ox + 68, oy + 68], fill=orb_c)
    if is_night:
        draw.ellipse([ox - 34, oy - 78, ox + 88, oy + 46], fill=top_c)

    # Rolling hills
    draw.ellipse([-180, int(h * 0.56), int(w * 0.72), int(h * 1.25)], fill=hill1_c)
    draw.ellipse([int(w * 0.34), int(h * 0.52), w + 220, int(h * 1.28)], fill=hill2_c)

    # Cozy storybook cottage silhouette on hills
    hx, hy = int(w * 0.50), int(h * 0.62)
    draw.rounded_rectangle([hx - 115, hy - 80, hx + 115, hy + 72], radius=14, fill=(255, 244, 224), outline=(72, 54, 112), width=5)
    draw.polygon([(hx - 140, hy - 74), (hx, hy - 188), (hx + 140, hy - 74)], fill=(122, 77, 224), outline=(72, 54, 112))
    draw.rounded_rectangle([hx - 28, hy - 6, hx + 28, hy + 72], radius=24, fill=(138, 92, 62))
    draw.ellipse([hx - 82, hy - 46, hx - 38, hy - 2], fill=(255, 224, 120), outline=(72, 54, 112), width=4)
    draw.ellipse([hx + 38, hy - 46, hx + 82, hy - 2], fill=(255, 224, 120), outline=(72, 54, 112), width=4)

    # Trees & sparkles
    for tx, ty in [(210, int(h * 0.68)), (310, int(h * 0.72)), (990, int(h * 0.66)), (1090, int(h * 0.72))]:
        draw.rectangle([tx - 10, ty, tx + 10, ty + 62], fill=(122, 82, 56))
        draw.ellipse([tx - 48, ty - 62, tx + 48, ty + 22], fill=(54, 146, 94))
        draw.ellipse([tx - 32, ty - 84, tx + 32, ty - 14], fill=(82, 178, 112))

    # Bottom caption pill showing scene summary
    pill_box = [64, h - 144, w - 64, h - 38]
    overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    odraw = ImageDraw.Draw(overlay)
    odraw.rounded_rectangle(pill_box, radius=28, fill=(28, 22, 56, 175))
    img = Image.alpha_composite(img.convert("RGBA"), overlay).convert("RGB")
    draw = ImageDraw.Draw(img)

    title_font = _load_font(28, bold=True)
    body_font = _load_font(22, bold=False)
    short_scene = prompt.split(", children's storybook")[0].strip()
    wrapped = textwrap.shorten(short_scene, width=96, placeholder="...")
    draw.text((100, h - 128), f"Scene {page_number}  •  Kahani AI Storybook Art", fill=(255, 214, 79), font=title_font)
    draw.text((100, h - 84), wrapped, fill=(248, 245, 255), font=body_font)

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
    Generates an illustration for a single story page with:
      1. SQLite + Disk Cache lookup (when use_cache=True)
      2. Primary provider: Hugging Face (if HF_API_TOKEN set) or Pollinations AI (free)
      3. Fault tolerance: automatic retry with backoff + Pillow local fallback
    """
    started = time.perf_counter()
    p_hash = _prompt_hash(prompt)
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
        # Provider 1: Hugging Face (if token configured)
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
                        time.sleep(0.4)

        # Provider 2: Pollinations AI (free, no key needed)
        if img_bytes is None:
            seed = (int(p_hash[:6], 16) + page_number) % 100000
            for attempt in range(max_retries):
                try:
                    img_bytes = _try_pollinations(prompt, seed=seed + attempt)
                    provider = "pollinations"
                    break
                except Exception as exc:
                    errors.append(str(exc))
                    retries += 1
                    if attempt < max_retries - 1:
                        time.sleep(0.5)

    # Provider 3: Local Pillow Fault-Tolerance Fallback
    if img_bytes is None:
        img_bytes = _render_local_storybook_art(prompt, page_number)
        provider = "local_pillow_fallback"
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

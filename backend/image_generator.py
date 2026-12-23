import base64
import hashlib
import io
import os
import time
import urllib.parse
from pathlib import Path
from typing import Any, Optional

import requests
from PIL import Image, ImageEnhance, ImageFilter

import database

BASE_DIR = Path(__file__).resolve().parent
IS_VERCEL = bool(os.getenv("VERCEL"))
GENERATED_ROOT = (
    Path("/tmp/generated_stories") if IS_VERCEL else (BASE_DIR.parent / "generated_stories")
)
IMAGES_DIR = GENERATED_ROOT / "images"
IMAGES_DIR.mkdir(parents=True, exist_ok=True)
SCENES_DIR = BASE_DIR / "assets" / "scenes"

# Curated child-safe fallback scenes (only used if all remote AI image providers are unavailable)
SCENE_LIBRARY = [
    ("garden.jpg", ["garden", "flower", "butterfl", "morning", "rose", "path", "nature", "clean", "sun"]),
    ("kite.jpg", ["kite", "park", "wind", "play", "friend", "hill", "meadow", "sky", "happy"]),
    ("star_window.jpg", ["window", "star", "wish", "night", "bed", "sleep", "room", "honest", "truth"]),
    ("sharing_tree.jpg", ["tree", "fruit", "apple", "share", "sharing", "picnic", "bird", "nest", "help"]),
    ("sailor.jpg", ["boat", "sea", "ocean", "sail", "brave", "courage", "water", "wave", "adventure"]),
    ("lanterns.jpg", ["lantern", "sunset", "evening", "celebrat", "family", "parent", "village", "gratitude", "thank"]),
    ("moon_fox.jpg", ["moon", "fox", "glow", "magic", "forest", "kind", "dream", "gentle"]),
]


def assign_unique_scene_indices(pages: list[dict[str, Any]]) -> list[int]:
    used: set[int] = set()
    assigned: list[int] = []
    n = len(SCENE_LIBRARY)

    for idx, pg in enumerate(pages):
        prompt_low = str(pg.get("imagePrompt") or pg.get("text") or "").lower()
        scored = []
        for s_idx, (_fname, keywords) in enumerate(SCENE_LIBRARY):
            score = sum(1 for k in keywords if k in prompt_low)
            scored.append((score, s_idx))
        scored.sort(key=lambda x: (-x[0], (x[1] - idx) % n))

        chosen = None
        for _score, s_idx in scored:
            if s_idx not in used:
                chosen = s_idx
                break
        if chosen is None:
            chosen = idx % n
        used.add(chosen)
        assigned.append(chosen)

    return assigned


def _prompt_hash(prompt: str, page_number: int = 1, scene_index: Optional[int] = None) -> str:
    tag = f"v6-ai-p{page_number}"
    normalized = f"{tag}:{' '.join(prompt.strip().lower().split())}"
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()[:16]


def _to_inline_data_url(img_bytes: bytes) -> str:
    img = Image.open(io.BytesIO(img_bytes)).convert("RGB")
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=85, optimize=True)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/jpeg;base64,{b64}"


def _build_storybook_prompt(prompt: str) -> str:
    clean = (
        prompt.replace("photorealistic", "")
        .replace("3D animated movie style", "")
        .strip()
    )
    return (
        f"adorable colorful children's picture book illustration, {clean}, "
        f"warm cheerful Disney Pixar storybook cartoon style, bright sunny pastel lighting, "
        f"smiling expressive child-friendly characters, full rich background, no text, no letters, no watermark"
    )


def _clean_crop_external_image(raw_bytes: bytes, crop_bottom_ratio: float = 0.0) -> bytes:
    img = Image.open(io.BytesIO(raw_bytes)).convert("RGB")
    w, h = img.size
    if w < 200 or h < 200:
        raise RuntimeError("External image too small")

    if crop_bottom_ratio > 0:
        img = img.crop((0, 0, w, int(h * (1.0 - crop_bottom_ratio))))
        w, h = img.size

    target_ratio = 4 / 3
    if w / h > target_ratio:
        nw = int(h * target_ratio)
        left = (w - nw) // 2
        img = img.crop((left, 0, left + nw, h))
    else:
        nh = int(w / target_ratio)
        top = (h - nh) // 2
        img = img.crop((0, top, w, top + nh))

    img = img.resize((760, 570), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=86, optimize=True)
    return buf.getvalue()


def _try_cloudflare_flux(prompt: str, account_id: str, api_token: str) -> bytes:
    """
    Cloudflare Workers AI — @cf/black-forest-labs/flux-1-schnell
    100% Free tier (10,000 neurons/day, no credit card), fast parallel execution, zero watermark!
    """
    url = (
        f"https://api.cloudflare.com/client/v4/accounts/{account_id}"
        f"/ai/run/@cf/black-forest-labs/flux-1-schnell"
    )
    headers = {
        "Authorization": f"Bearer {api_token}",
        "Content-Type": "application/json",
    }
    resp = requests.post(
        url,
        headers=headers,
        json={"prompt": _build_storybook_prompt(prompt)},
        timeout=25,
    )
    if resp.status_code != 200:
        raise RuntimeError(f"Cloudflare HTTP {resp.status_code}: {resp.text[:140]}")

    ctype = (resp.headers.get("content-type") or "").lower()
    if "image" in ctype:
        return _clean_crop_external_image(resp.content, crop_bottom_ratio=0.0)

    data = resp.json()
    b64_img = (data.get("result") or {}).get("image")
    if not b64_img:
        raise RuntimeError("Cloudflare response missing result.image")
    raw = base64.b64decode(b64_img)
    return _clean_crop_external_image(raw, crop_bottom_ratio=0.0)


def _try_pollinations_with_key(prompt: str, api_key: str, seed: int) -> bytes:
    """
    Pollinations AI authenticated API (enter.pollinations.ai free key).
    Unlocks 20 req/min & parallel multi-page generation without the 45s anonymous IP limit!
    """
    styled = _build_storybook_prompt(prompt)
    encoded = urllib.parse.quote(styled, safe="")
    headers = {
        "Authorization": f"Bearer {api_key}",
        "User-Agent": "KahaniAI-Storybook/6.0",
    }
    endpoints = [
        f"https://gen.pollinations.ai/image/{encoded}?model=flux&width=768&height=660&nologo=true&seed={seed}",
        f"https://image.pollinations.ai/prompt/{encoded}?model=flux&width=768&height=660&nologo=true&seed={seed}",
    ]
    last_err = "Pollinations key error"
    for url in endpoints:
        try:
            resp = requests.get(url, headers=headers, timeout=22)
            ctype = (resp.headers.get("content-type") or "").lower()
            if resp.status_code == 200 and "image" in ctype:
                return _clean_crop_external_image(resp.content, crop_bottom_ratio=0.14)
            last_err = f"Pollinations HTTP {resp.status_code}: {resp.text[:120]}"
        except Exception as exc:
            last_err = str(exc)
    raise RuntimeError(last_err)


def _try_huggingface(prompt: str, token: str) -> bytes:
    url = "https://router.huggingface.co/fal-ai/fal-ai/flux/schnell"
    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
    }
    resp = requests.post(
        url,
        headers=headers,
        json={"prompt": _build_storybook_prompt(prompt), "image_size": "landscape_4_3"},
        timeout=18,
    )
    if resp.status_code != 200:
        raise RuntimeError(f"HF HTTP {resp.status_code}")
    ctype = (resp.headers.get("content-type") or "").lower()
    if "image" in ctype:
        return _clean_crop_external_image(resp.content, crop_bottom_ratio=0.0)
    data = resp.json()
    img_url = (data.get("images") or [{}])[0].get("url")
    if not img_url:
        raise RuntimeError("HF response missing image URL")
    img_resp = requests.get(img_url, timeout=15)
    if img_resp.status_code != 200:
        raise RuntimeError(f"HF image download HTTP {img_resp.status_code}")
    return _clean_crop_external_image(img_resp.content, crop_bottom_ratio=0.0)


def _try_pollinations_anonymous(prompt: str, seed: int) -> bytes:
    styled = _build_storybook_prompt(prompt)
    encoded = urllib.parse.quote(styled, safe="")
    url = (
        f"https://image.pollinations.ai/prompt/{encoded}"
        f"?width=768&height=660&model=flux&nologo=true&seed={seed}"
    )
    resp = requests.get(url, timeout=14, headers={"User-Agent": "KahaniAI-Storybook/6.0"})
    if resp.status_code != 200:
        raise RuntimeError(f"Pollinations HTTP {resp.status_code}")
    ctype = (resp.headers.get("content-type") or "").lower()
    if "image" not in ctype:
        raise RuntimeError("Pollinations returned non-image response")
    return _clean_crop_external_image(resp.content, crop_bottom_ratio=0.14)


def _render_curated_storybook_art(
    prompt: str,
    page_number: int,
    scene_index: Optional[int] = None,
) -> bytes:
    idx = (
        scene_index % len(SCENE_LIBRARY)
        if scene_index is not None
        else (page_number - 1) % len(SCENE_LIBRARY)
    )
    scene_path = SCENES_DIR / SCENE_LIBRARY[idx][0]
    if scene_path.exists():
        img = Image.open(scene_path).convert("RGB")
        hi = img.resize((1200, 900), Image.Resampling.LANCZOS)
        hi = ImageEnhance.Color(hi).enhance(1.05)
        hi = ImageEnhance.Brightness(hi).enhance(1.02)
        hi = hi.filter(ImageFilter.UnsharpMask(radius=1.2, percent=55, threshold=2))
        final_img = hi.resize((760, 570), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        final_img.save(buf, format="JPEG", quality=86, optimize=True)
        return buf.getvalue()

    img = Image.new("RGB", (760, 570), (146, 206, 248))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=85)
    return buf.getvalue()


def generate_page_image(
    prompt: str,
    page_number: int,
    use_cache: bool = True,
    save_to_cache: bool = True,
    max_retries: int = 2,
    force_local_fallback: bool = False,
    scene_index: Optional[int] = None,
) -> dict[str, Any]:
    """
    Multi-provider Fault-Tolerant AI Image Pipeline:
      1. SQLite + Disk Cache lookup (when use_cache=True)
      2. Cloudflare Workers AI FLUX.1-schnell (if CF_ACCOUNT_ID + CF_API_TOKEN set) — FREE, fast parallel, zero watermark
      3. Pollinations AI with Free API Key (if POLLINATIONS_API_KEY set) — FREE, 20 req/min
      4. Hugging Face Inference Providers (if HF_API_TOKEN set)
      5. Pollinations Anonymous (rate-limited fallback)
      6. Curated 7-scene 3D Storybook Studio (offline safety net)
    """
    started = time.perf_counter()
    p_hash = _prompt_hash(prompt, page_number=page_number, scene_index=scene_index)
    filename = f"img_{p_hash}.jpg"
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

    cf_account = os.getenv("CF_ACCOUNT_ID", "").strip()
    cf_token = os.getenv("CF_API_TOKEN", "").strip()
    poll_key = os.getenv("POLLINATIONS_API_KEY", "").strip()
    hf_token = os.getenv("HF_API_TOKEN", "").strip()
    allow_anon_poll = os.getenv("ENABLE_POLLINATIONS", "true").strip().lower() != "false"

    img_bytes: bytes | None = None
    provider = "storybook_studio"
    retries = 0
    fallback_used = False
    errors: list[str] = []
    seed = (int(p_hash[:6], 16) + page_number * 47) % 100000

    if not force_local_fallback:
        # Provider 1: Cloudflare Workers AI (FLUX.1-schnell — fastest & cleanest parallel free API!)
        if cf_account and cf_token:
            for attempt in range(max_retries):
                try:
                    img_bytes = _try_cloudflare_flux(prompt, cf_account, cf_token)
                    provider = "cloudflare_flux"
                    break
                except Exception as exc:
                    errors.append(str(exc))
                    retries += 1
                    if attempt < max_retries - 1:
                        time.sleep(0.4)

        # Provider 2: Pollinations AI with Free API Key (enter.pollinations.ai)
        if img_bytes is None and poll_key:
            for attempt in range(max_retries):
                try:
                    img_bytes = _try_pollinations_with_key(prompt, poll_key, seed=seed + attempt * 17)
                    provider = "pollinations_api"
                    break
                except Exception as exc:
                    errors.append(str(exc))
                    retries += 1
                    if attempt < max_retries - 1:
                        time.sleep(0.6)

        # Provider 3: Hugging Face (if user has HF credits)
        if img_bytes is None and hf_token:
            try:
                img_bytes = _try_huggingface(prompt, hf_token)
                provider = "huggingface"
            except Exception as exc:
                errors.append(str(exc))
                retries += 1

        # Provider 4: Pollinations Anonymous (only if no dedicated image key worked)
        if img_bytes is None and allow_anon_poll and not poll_key:
            try:
                img_bytes = _try_pollinations_anonymous(prompt, seed=seed)
                provider = "pollinations_flux"
            except Exception as exc:
                errors.append(str(exc))
                retries += 1

    # Provider 5: Curated Storybook Studio offline fallback
    if img_bytes is None:
        img_bytes = _render_curated_storybook_art(
            prompt, page_number=page_number, scene_index=scene_index
        )
        provider = "storybook_studio"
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

import os
import re
import sqlite3
import sys
import time
from pathlib import Path
from typing import Literal, Optional

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
import requests
import urllib.parse

import auth
import database
import parallel_processor
import pdf_export
import safety_filter
import story_generator

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BASE_DIR.parent
GENERATED_DIR = (
    Path("/tmp/generated_stories")
    if os.getenv("VERCEL")
    else (PROJECT_ROOT / "generated_stories")
)
FRONTEND_DIST = PROJECT_ROOT / "frontend" / "dist"

(GENERATED_DIR / "images").mkdir(parents=True, exist_ok=True)
(GENERATED_DIR / "pdfs").mkdir(parents=True, exist_ok=True)

database.init_db()

app = FastAPI(
    title="Kahani AI — PDC Backend",
    description="Parallel & Distributed Computing Children's Storybook API with Parent Auth & Child Profiles",
    version="3.0.0",
)

cors_env = os.getenv("CORS_ORIGINS", "").strip()
allowed_origins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4000",
    "http://127.0.0.1:4000",
    "http://localhost:3000",
]
if cors_env:
    allowed_origins.extend([o.strip() for o in cors_env.split(",") if o.strip()])

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/generated", StaticFiles(directory=str(GENERATED_DIR)), name="generated")


# ---------- Request Schemas ----------

class RegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=80)
    email: str = Field(..., min_length=5, max_length=120)
    password: str = Field(..., min_length=6, max_length=128)


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=120)
    password: str = Field(..., min_length=1, max_length=128)


class ChildProfileRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=60)
    age: str = Field(default="6", max_length=20)
    preferred_lang: Literal["English", "Urdu", "Roman Urdu"] = "English"
    avatar: str = Field(default="🌟", max_length=12)
    favorite_theme: str = Field(default="Honesty", max_length=80)


class StoryRequest(BaseModel):
    child_id: Optional[int] = None
    topic: str = Field(default="Honesty", min_length=1, max_length=120)
    name: str = Field(default="Zaara", max_length=60)
    age: str = Field(default="6", max_length=20)
    lang: Literal["English", "Urdu", "Roman Urdu"] = "English"
    pages: int = Field(default=4, ge=2, le=8)
    mode: Literal["sequential", "parallel", "parallel_cached"] = "parallel_cached"
    workers: int = Field(default=4, ge=1, le=8)


class BenchmarkRequest(BaseModel):
    story_id: Optional[int] = None
    topic: str = Field(default="Honesty", min_length=1, max_length=120)
    page_count: int = Field(default=4, ge=2, le=8)
    workers: int = Field(default=4, ge=2, le=8)


class TtsRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=1500)
    lang: str = Field(default="ur", max_length=16)


def _split_tts_chunks(text: str, max_len: int = 170) -> list[str]:
    clean = " ".join(text.strip().split())
    if len(clean) <= max_len:
        return [clean]
    # Split nicely on Urdu (۔) or English sentence punctuation
    parts = re.split(r"(?<=[۔.!?؟])\s+", clean)
    chunks: list[str] = []
    buf = ""
    for part in parts:
        if len(part) > max_len:
            words = part.split(" ")
            for w in words:
                if len(buf) + len(w) + 1 > max_len:
                    if buf:
                        chunks.append(buf.strip())
                    buf = w
                else:
                    buf = f"{buf} {w}".strip()
        elif len(buf) + len(part) + 1 > max_len:
            if buf:
                chunks.append(buf.strip())
            buf = part
        else:
            buf = f"{buf} {part}".strip()
    if buf:
        chunks.append(buf.strip())
    return chunks or [clean[:max_len]]


EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


# ---------- Health ----------

@app.get("/api/health")
def health():
    gemini_configured = bool(os.getenv("GEMINI_API_KEY", "").strip())
    hf_configured = bool(os.getenv("HF_API_TOKEN", "").strip())
    stats = database.get_cache_stats()
    return {
        "status": "online",
        "backend": "Python FastAPI",
        "python_version": sys.version.split()[0],
        "cpu_cores": os.cpu_count() or 1,
        "max_workers": int(os.getenv("MAX_WORKERS", "4")),
        "providers": {
            "gemini": gemini_configured,
            "huggingface": hf_configured,
            "pollinations": True,
            "local_pillow_fallback": True,
        },
        "ai": gemini_configured,
        "stats": stats,
        "production_frontend_ready": (FRONTEND_DIST / "index.html").exists(),
        "timestamp": round(time.time(), 2),
    }


# ---------- Parent Authentication ----------

@app.post("/api/auth/register")
def register(req: RegisterRequest):
    email = req.email.strip().lower()
    if not EMAIL_RE.match(email):
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    if len(req.password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters long.")

    pw_hash = auth.hash_password(req.password)
    try:
        user = database.create_user(req.full_name, email, pw_hash)
    except sqlite3.IntegrityError:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    token = auth.create_access_token(user["id"], user["email"])
    full_user = database.get_user_by_id(user["id"]) or user
    return {"token": token, "user": full_user}


@app.post("/api/auth/login")
def login(req: LoginRequest):
    record = database.get_user_with_password_by_email(req.email)
    if not record or not auth.verify_password(req.password, record["password_hash"]):
        raise HTTPException(status_code=401, detail="Incorrect email or password.")

    token = auth.create_access_token(record["id"], record["email"])
    full_user = database.get_user_by_id(record["id"])
    return {"token": token, "user": full_user}


@app.get("/api/auth/me")
def me(current_user: dict = Depends(auth.get_current_user)):
    return {"user": current_user}


# ---------- Children Profiles CRUD ----------

@app.get("/api/children")
def list_children(current_user: dict = Depends(auth.get_current_user)):
    return {"children": database.list_children(current_user["id"])}


@app.post("/api/children")
def create_child(
    req: ChildProfileRequest,
    current_user: dict = Depends(auth.get_current_user),
):
    child = database.create_child(
        user_id=current_user["id"],
        name=req.name,
        age=req.age,
        preferred_lang=req.preferred_lang,
        avatar=req.avatar,
        favorite_theme=req.favorite_theme,
    )
    return {"child": child}


@app.put("/api/children/{child_id}")
def update_child(
    child_id: int,
    req: ChildProfileRequest,
    current_user: dict = Depends(auth.get_current_user),
):
    child = database.update_child(
        child_id=child_id,
        user_id=current_user["id"],
        name=req.name,
        age=req.age,
        preferred_lang=req.preferred_lang,
        avatar=req.avatar,
        favorite_theme=req.favorite_theme,
    )
    if not child:
        raise HTTPException(status_code=404, detail="Child profile not found.")
    return {"child": child}


@app.delete("/api/children/{child_id}")
def delete_child(
    child_id: int,
    current_user: dict = Depends(auth.get_current_user),
):
    deleted = database.delete_child(child_id, current_user["id"])
    if not deleted:
        raise HTTPException(status_code=404, detail="Child profile not found.")
    return {"deleted": True, "id": child_id}


# ---------- Story Generation & Library ----------

@app.post("/api/story")
def create_story(
    req: StoryRequest,
    current_user: Optional[dict] = Depends(auth.get_optional_user),
):
    pipeline_start = time.perf_counter()

    child_id = None
    child_name = req.name.strip() or "Zaara"
    age = req.age.strip() or "6"
    lang = req.lang

    # If a logged-in parent picked one of their saved child profiles, link it securely
    if current_user and req.child_id is not None:
        child = database.get_child(req.child_id, current_user["id"])
        if child:
            child_id = child["id"]
            if not req.name.strip():
                child_name = child["name"]

    # Stage 1: AI Story Generation (Serial LLM Step)
    raw = story_generator.generate_story(
        topic=req.topic.strip(),
        child_name=child_name,
        age=age,
        language=lang,
        page_count=req.pages,
    )

    # Stage 2: Child-Safety Filter (Serial Verification Step)
    safety_report = safety_filter.run_safety_check(raw, age=age)

    # Stage 3: Illustration Generation (Sequential vs Parallel vs Parallel+Cache)
    if req.mode == "sequential":
        img_batch = parallel_processor.generate_images_sequential(
            raw["pages"], use_cache=False, save_to_cache=True
        )
    elif req.mode == "parallel":
        img_batch = parallel_processor.generate_images_parallel(
            raw["pages"],
            max_workers=req.workers,
            use_cache=False,
            save_to_cache=True,
        )
    else:
        img_batch = parallel_processor.generate_images_parallel(
            raw["pages"],
            max_workers=req.workers,
            use_cache=True,
            save_to_cache=True,
        )

    # Stage 4: Story Assembly
    by_page = {r["page_number"]: r for r in img_batch["results"]}
    assembled_pages = []
    for pg in raw["pages"]:
        res = by_page.get(pg["page_number"], {})
        assembled_pages.append(
            {
                "page_number": pg["page_number"],
                "text": pg["text"],
                "imagePrompt": pg["imagePrompt"],
                "imageUrl": res.get("imageUrl"),
                "localPath": res.get("localPath"),
                "provider": res.get("provider", "unknown"),
                "cache_hit": res.get("cache_hit", False),
                "retries": res.get("retries", 0),
                "fallback_used": res.get("fallback_used", False),
                "worker": res.get("worker", "MainThread"),
                "duration_sec": res.get("duration_sec", 0.0),
                "start_offset_sec": res.get("start_offset_sec", 0.0),
                "end_offset_sec": res.get("end_offset_sec", 0.0),
            }
        )

    total_time = round(time.perf_counter() - pipeline_start, 4)
    story_time = float(raw.get("story_gen_time_sec", 0.0))
    safety_time = float(safety_report.get("safety_time_sec", 0.0))
    image_time = float(img_batch.get("total_time_sec", 0.0))
    sum_page_times = round(sum(p["duration_sec"] for p in assembled_pages), 4)
    estimated_speedup = (
        round(sum_page_times / max(image_time, 0.0001), 2)
        if req.mode != "sequential" and sum_page_times > 0
        else 1.0
    )

    story_doc = {
        "user_id": current_user["id"] if current_user else None,
        "child_id": child_id,
        "title": raw["title"],
        "moral": raw["moral"],
        "child_name": child_name,
        "age": age,
        "topic": req.topic.strip(),
        "language": lang,
        "page_count": len(assembled_pages),
        "execution_mode": req.mode,
        "workers_used": img_batch["workers_used"],
        "demo": not raw.get("ai_used", False),
        "story_provider": raw.get("story_provider", "unknown"),
        "ai_note": raw.get("ai_note", ""),
        "safety": safety_report,
        "metrics": {
            "execution_mode": req.mode,
            "workers_used": img_batch["workers_used"],
            "story_gen_time_sec": story_time,
            "safety_time_sec": safety_time,
            "image_gen_time_sec": image_time,
            "sum_of_individual_page_times_sec": sum_page_times,
            "estimated_parallel_speedup": estimated_speedup,
            "total_time_sec": total_time,
            "cache_hits": img_batch["cache_hits"],
            "total_retries": img_batch["total_retries"],
            "fallbacks_used": img_batch["fallbacks_used"],
            "story_provider": raw.get("story_provider", "unknown"),
        },
        "pages": assembled_pages,
        "coverUrl": assembled_pages[0]["imageUrl"] if assembled_pages else None,
    }

    story_id = database.save_story(story_doc)
    story_doc["id"] = story_id
    return story_doc


@app.get("/api/stories")
def list_stories(
    limit: int = 30,
    child_id: Optional[int] = Query(default=None),
    current_user: Optional[dict] = Depends(auth.get_optional_user),
):
    uid = current_user["id"] if current_user else None
    return {
        "stories": database.list_stories(limit=limit, user_id=uid, child_id=child_id),
        "scoped_to_user": uid is not None,
    }


@app.get("/api/stories/{story_id}")
def get_story(
    story_id: int,
    current_user: Optional[dict] = Depends(auth.get_optional_user),
):
    story = database.get_story(story_id)
    if not story:
        raise HTTPException(status_code=404, detail="Story not found")
    if story.get("user_id") is not None:
        if not current_user or story["user_id"] != current_user["id"]:
            raise HTTPException(status_code=403, detail="This story belongs to another account.")
    return story


@app.delete("/api/stories/{story_id}")
def delete_story(
    story_id: int,
    current_user: Optional[dict] = Depends(auth.get_optional_user),
):
    uid = current_user["id"] if current_user else None
    deleted = database.delete_story(story_id, user_id=uid)
    if not deleted:
        raise HTTPException(status_code=404, detail="Story not found or unauthorized.")
    return {"deleted": True, "id": story_id}


@app.get("/api/stories/{story_id}/pdf")
def download_story_pdf(story_id: int):
    story = database.get_story(story_id)
    if not story:
        raise HTTPException(status_code=404, detail="Story not found")
    pdf_path = pdf_export.export_story_pdf(story)
    return FileResponse(
        path=str(pdf_path),
        media_type="application/pdf",
        filename=f"kahani-story-{story_id}.pdf",
    )


# ---------- PDC Benchmarks & Cache ----------

@app.post("/api/benchmark")
def run_benchmark(
    req: BenchmarkRequest,
    current_user: Optional[dict] = Depends(auth.get_optional_user),
):
    story_gen_time = 1.6
    safety_time = 0.02
    topic = req.topic
    story_id = req.story_id

    if req.story_id is not None:
        story = database.get_story(req.story_id)
        if not story:
            raise HTTPException(status_code=404, detail="Story not found for benchmark")
        pages = [
            {
                "page_number": p.get("page_number", idx + 1),
                "imagePrompt": p.get("imagePrompt")
                or f"children's storybook scene {idx + 1} about {story.get('topic', 'kindness')}",
            }
            for idx, p in enumerate(story["pages"])
        ]
        story_gen_time = float(story.get("metrics", {}).get("story_gen_time_sec", 1.5) or 1.5)
        safety_time = float(story.get("metrics", {}).get("safety_time_sec", 0.02) or 0.02)
        topic = story.get("topic", topic)
    else:
        scenes = [
            "a cheerful child waking up in a sunlit village bedroom with blooming flowers",
            "a child walking along a colorful garden path meeting a tiny lost songbird",
            "a child kindly helping a friend untangle a bright star kite from bushes",
            "children celebrating together under glowing golden garden lanterns at twilight",
            "a child smiling peacefully beside a cozy window under a crescent moon",
            "happy friends sharing fruit beneath a giant magical glowing tree",
            "friendly bluebirds singing cheerful songs over a sunny green meadow",
            "a peaceful starry night sky floating over a warm village storybook cottage",
        ]
        pages = [
            {
                "page_number": i + 1,
                "imagePrompt": f"{scenes[i % len(scenes)]}, theme: {topic}, children's storybook illustration",
            }
            for i in range(req.page_count)
        ]

    result = parallel_processor.run_pdc_benchmark(
        pages=pages,
        workers=req.workers,
        story_gen_time_sec=story_gen_time,
        safety_time_sec=safety_time,
        story_id=story_id,
        topic=topic,
    )
    bench_id = database.save_benchmark(
        result, user_id=current_user["id"] if current_user else None
    )
    result["id"] = bench_id
    return result


@app.get("/api/benchmarks")
def get_benchmarks(limit: int = 15):
    return {"benchmarks": database.list_benchmarks(limit=limit)}


@app.delete("/api/cache")
def clear_cache():
    removed = database.clear_image_cache()
    return {"cleared": True, "removed_entries": removed}


@app.post("/api/tts")
def text_to_speech(req: TtsRequest):
    """
    Real Urdu & English audio narration endpoint.
    Solves the browser Web Speech API missing Urdu (ur-PK) voice limitation
    by streaming crisp MP3 audio directly to the Flipbook player.
    """
    tl = "ur" if req.lang.lower().startswith("ur") else "en"
    chunks = _split_tts_chunks(req.text, max_len=170)
    audio_parts: list[bytes] = []

    for chunk in chunks:
        q = urllib.parse.quote(chunk, safe="")
        url = (
            f"https://translate.google.com/translate_tts"
            f"?ie=UTF-8&client=tw-ob&tl={tl}&q={q}"
        )
        try:
            r = requests.get(
                url,
                headers={"User-Agent": "Mozilla/5.0"},
                timeout=12,
            )
            if r.status_code == 200 and r.content:
                audio_parts.append(r.content)
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"TTS network error: {exc}")

    if not audio_parts:
        raise HTTPException(status_code=502, detail="Could not generate speech audio.")

    return Response(content=b"".join(audio_parts), media_type="audio/mpeg")


# ---------- Production React SPA Serving (Single-Service Deploy) ----------

if (FRONTEND_DIST / "assets").exists():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIST / "assets")), name="frontend-assets")


@app.get("/{full_path:path}")
def serve_frontend(full_path: str):
    if full_path.startswith("api/") or full_path.startswith("generated/"):
        raise HTTPException(status_code=404, detail="Not found")
    index_file = FRONTEND_DIST / "index.html"
    if index_file.exists():
        candidate = FRONTEND_DIST / full_path
        if full_path and candidate.exists() and candidate.is_file():
            return FileResponse(str(candidate))
        return FileResponse(str(index_file))
    return {
        "app": "Kahani AI Backend (FastAPI — PDC Edition)",
        "status": "running",
        "docs": "/docs",
        "health": "/api/health",
    }


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", "4000"))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=True)

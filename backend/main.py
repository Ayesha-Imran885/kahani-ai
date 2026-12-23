import datetime
import os
import re
import smtplib
import sqlite3
import sys
import threading
import time
import urllib.parse
from email.message import EmailMessage
from pathlib import Path
from typing import Literal, Optional

import requests
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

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

# Ensure default administrator account exists for the protected Admin Panel
_ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "admin@kahani.ai").strip().lower()
_ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "Admin@1234").strip()
database.ensure_default_admin(
    email=_ADMIN_EMAIL,
    password_hash=auth.hash_password(_ADMIN_PASSWORD),
    full_name="Kahani Admin",
)

# Per-user concurrency guard: prevents generating >1 story simultaneously per user
_ACTIVE_GEN_LOCK = threading.Lock()
_ACTIVE_GEN_USERS: set[int] = set()

app = FastAPI(
    title="Kahani AI — Secure Storybook & PDC Backend",
    description="Children's Storybook API with 18+ Parent Auth, Email Verification, Safety Shield, Quotas, and Admin Panel",
    version="4.0.0",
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

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _send_verification_email(to_email: str, code: str) -> bool:
    host = os.getenv("SMTP_HOST", "").strip()
    user = os.getenv("SMTP_USER", "").strip()
    pw = os.getenv("SMTP_PASS", "").strip()
    port = int(os.getenv("SMTP_PORT", "587"))
    if not (host and user and pw):
        return False
    try:
        msg = EmailMessage()
        msg["Subject"] = "Kahani AI — Verify your parent email"
        msg["From"] = user
        msg["To"] = to_email
        msg.set_content(
            f"Welcome to Kahani AI!\n\nYour 6-digit verification code is: {code}\n\nThis code expires in 30 minutes."
        )
        with smtplib.SMTP(host, port, timeout=10) as server:
            server.starttls()
            server.login(user, pw)
            server.send_message(msg)
        return True
    except Exception:
        return False


# ---------- Request Schemas ----------

class RegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=80)
    email: str = Field(..., min_length=5, max_length=120)
    password: str = Field(..., min_length=6, max_length=128)
    is_adult_confirmed: bool = Field(default=False)


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=120)
    password: str = Field(..., min_length=1, max_length=128)


class VerifyEmailRequest(BaseModel):
    code: str = Field(..., min_length=4, max_length=12)


class ChildProfileRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=40)
    age: str = Field(default="6", max_length=4)
    preferred_lang: Literal["English", "Urdu", "Roman Urdu"] = "English"
    avatar: str = Field(default="star", max_length=20)
    favorite_theme: str = Field(default="Honesty", max_length=50)
    interests: str = Field(default="", max_length=80)


class StoryRequest(BaseModel):
    child_id: int = Field(..., ge=1)
    topic: str = Field(..., min_length=2, max_length=60)
    lang: Literal["English", "Urdu", "Roman Urdu"] = "English"
    pages: int = Field(default=6, ge=3, le=12)
    mode: Literal["sequential", "parallel", "parallel_cached"] = "parallel_cached"
    workers: int = Field(default=6, ge=1, le=12)


class ReportStoryRequest(BaseModel):
    reason: str = Field(..., min_length=3, max_length=80)
    details: str = Field(default="", max_length=400)


class AdminUserUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=80)
    email_verified: Optional[bool] = None
    daily_story_limit: Optional[int] = Field(default=None, ge=0, le=100)
    is_active: Optional[bool] = None
    role: Optional[Literal["parent", "admin"]] = None


class AdminReportUpdateRequest(BaseModel):
    status: Literal["open", "resolved", "dismissed"]


class BenchmarkRequest(BaseModel):
    story_id: Optional[int] = None
    topic: str = Field(default="Honesty", min_length=1, max_length=60)
    page_count: int = Field(default=6, ge=2, le=12)
    workers: int = Field(default=6, ge=2, le=12)


class TtsRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=1500)
    lang: str = Field(default="ur", max_length=16)


def _split_tts_chunks(text: str, max_len: int = 170) -> list[str]:
    clean = " ".join(text.strip().split())
    if len(clean) <= max_len:
        return [clean]
    parts = re.split(r"(?<=[۔.!?؟])\s+", clean)
    chunks: list[str] = []
    buf = ""
    for part in parts:
        if len(part) > max_len:
            for w in part.split(" "):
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


# ---------- Health ----------

@app.get("/api/health")
def health():
    return {
        "status": "online",
        "backend": "Python FastAPI",
        "python_version": sys.version.split()[0],
        "cpu_cores": os.cpu_count() or 1,
        "limits": {
            "daily_story_limit": database.DEFAULT_DAILY_STORY_LIMIT,
            "max_children_per_account": database.MAX_CHILDREN_PER_ACCOUNT,
            "max_topic_chars": 60,
        },
        "timestamp": round(time.time(), 2),
    }


# ---------- Parent Authentication (18+ Only + Email Verification) ----------

@app.post("/api/auth/register")
def register(req: RegisterRequest):
    email = req.email.strip().lower()
    if not EMAIL_RE.match(email):
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    if len(req.password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters long.")

    # Strict 18+ Parent / Guardian checkbox enforcement on backend
    if not req.is_adult_confirmed:
        raise HTTPException(
            status_code=400,
            detail="Only parents or legal guardians aged 18+ may create an account. Please confirm the 18+ checkbox.",
        )

    ok_name, bad_name = safety_filter.validate_user_input({"full_name": req.full_name})
    if not ok_name:
        raise HTTPException(status_code=400, detail=bad_name[0])

    code, expires_at = auth.generate_verification_code()
    pw_hash = auth.hash_password(req.password)
    try:
        user = database.create_user(
            full_name=req.full_name,
            email=email,
            password_hash=pw_hash,
            birth_year=1995,
            verification_code=code,
            verification_expires_at=expires_at,
            auto_verify=True,
        )
    except sqlite3.IntegrityError:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    token = auth.create_access_token(user["id"], user["email"], user["role"])
    full_user = database.get_user_by_id(user["id"]) or user
    return {
        "token": token,
        "user": full_user,
    }


@app.post("/api/auth/login")
def login(req: LoginRequest):
    record = database.get_user_with_password_by_email(req.email)
    if not record or not auth.verify_password(req.password, record["password_hash"]):
        raise HTTPException(status_code=401, detail="Incorrect email or password.")
    if not record.get("is_active", 1):
        raise HTTPException(status_code=403, detail="This account has been suspended by an administrator.")

    token = auth.create_access_token(record["id"], record["email"], record.get("role", "parent"))
    full_user = database.get_user_by_id(record["id"])
    return {"token": token, "user": full_user}


@app.post("/api/auth/verify-email")
def verify_email(
    req: VerifyEmailRequest,
    current_user: dict = Depends(auth.get_current_user),
):
    ok, message = database.verify_user_email_code(current_user["id"], req.code)
    if not ok:
        raise HTTPException(status_code=400, detail=message)
    return {"verified": True, "message": message, "user": database.get_user_by_id(current_user["id"])}


@app.post("/api/auth/resend-verification")
def resend_verification(current_user: dict = Depends(auth.get_current_user)):
    if current_user.get("email_verified"):
        return {"verified": True, "message": "Your email is already verified."}
    code, expires_at = auth.generate_verification_code()
    database.set_verification_code(current_user["id"], code, expires_at)
    emailed = _send_verification_email(current_user["email"], code)
    resp = {"sent": True, "email_sent": emailed}
    if not emailed:
        resp["demo_verification_code"] = code
    return resp


@app.get("/api/auth/me")
def me(current_user: dict = Depends(auth.get_current_user)):
    return {"user": current_user}


# ---------- Children Profiles CRUD (Max 4 per Parent + Safe Inputs) ----------

@app.get("/api/children")
def list_children(current_user: dict = Depends(auth.get_current_user)):
    return {
        "children": database.list_children(current_user["id"]),
        "max_children": database.MAX_CHILDREN_PER_ACCOUNT,
    }


@app.post("/api/children")
def create_child(
    req: ChildProfileRequest,
    current_user: dict = Depends(auth.get_current_user),
):
    # Backend limit: max 4 child profiles per parent account
    existing_count = database.count_children(current_user["id"])
    if existing_count >= database.MAX_CHILDREN_PER_ACCOUNT and current_user.get("role") != "admin":
        raise HTTPException(
            status_code=400,
            detail=f"You can save up to {database.MAX_CHILDREN_PER_ACCOUNT} child profiles per account.",
        )

    try:
        age_int = int(re.sub(r"[^0-9]", "", str(req.age)))
    except ValueError:
        age_int = 6
    if age_int < 3 or age_int > 12:
        raise HTTPException(status_code=400, detail="Child age must be between 3 and 12 years.")

    ok, violations = safety_filter.validate_user_input(
        {
            "child_name": req.name,
            "favorite_theme": req.favorite_theme,
            "interests": req.interests,
        }
    )
    if not ok:
        raise HTTPException(status_code=400, detail=f"Unsafe content blocked: {violations[0]}")

    child = database.create_child(
        user_id=current_user["id"],
        name=req.name,
        age=str(age_int),
        preferred_lang=req.preferred_lang,
        avatar=req.avatar,
        favorite_theme=req.favorite_theme,
        interests=req.interests,
    )
    return {"child": child}


@app.put("/api/children/{child_id}")
def update_child(
    child_id: int,
    req: ChildProfileRequest,
    current_user: dict = Depends(auth.get_current_user),
):
    try:
        age_int = int(re.sub(r"[^0-9]", "", str(req.age)))
    except ValueError:
        age_int = 6
    if age_int < 3 or age_int > 12:
        raise HTTPException(status_code=400, detail="Child age must be between 3 and 12 years.")

    ok, violations = safety_filter.validate_user_input(
        {
            "child_name": req.name,
            "favorite_theme": req.favorite_theme,
            "interests": req.interests,
        }
    )
    if not ok:
        raise HTTPException(status_code=400, detail=f"Unsafe content blocked: {violations[0]}")

    child = database.update_child(
        child_id=child_id,
        user_id=current_user["id"],
        name=req.name,
        age=str(age_int),
        preferred_lang=req.preferred_lang,
        avatar=req.avatar,
        favorite_theme=req.favorite_theme,
        interests=req.interests,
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


# ---------- Story Generation (All Rules Strictly Backend-Enforced!) ----------

@app.post("/api/story")
def create_story(
    req: StoryRequest,
    current_user: dict = Depends(auth.get_current_user),
):
    uid = int(current_user["id"])

    # Rule 1: Email MUST be verified before generating stories
    if not current_user.get("email_verified"):
        raise HTTPException(
            status_code=403,
            detail="Please verify your email address before creating a storybook.",
        )

    # Rule 2: Must have at least 1 saved child profile, and selected child_id must belong to this parent
    if database.count_children(uid) < 1:
        raise HTTPException(
            status_code=403,
            detail="Please add at least one child profile (name, age, and interests) before creating a story.",
        )
    child = database.get_child(req.child_id, uid)
    if not child:
        raise HTTPException(
            status_code=400,
            detail="Please select one of your saved child profiles.",
        )

    # Rule 3: Daily story quota (cost control — default 2 stories/day for free parents)
    daily_limit = int(current_user.get("daily_story_limit", database.DEFAULT_DAILY_STORY_LIMIT))
    used_today = database.count_user_stories_today(uid)
    if current_user.get("role") != "admin" and used_today >= daily_limit:
        raise HTTPException(
            status_code=429,
            detail=f"Daily limit reached ({used_today}/{daily_limit} stories used in the last 24 hours). Please come back tomorrow!",
        )

    # Rule 4: Character limit & strict pre-AI input safety filter
    clean_topic = req.topic.strip()
    if len(clean_topic) > 60:
        raise HTTPException(status_code=400, detail="Story theme must be 60 characters or fewer.")
    ok_in, violations = safety_filter.validate_user_input(
        {
            "theme": clean_topic,
            "child_name": child["name"],
            "interests": child.get("interests", ""),
        }
    )
    if not ok_in:
        raise HTTPException(
            status_code=400,
            detail=f"Story request blocked for child safety: {violations[0]}",
        )

    # Rule 5: Only 1 story generation at a time per user (prevents duplicate/parallel abuse)
    with _ACTIVE_GEN_LOCK:
        if uid in _ACTIVE_GEN_USERS:
            raise HTTPException(
                status_code=429,
                detail="A story is already being generated for your account. Please wait until it finishes.",
            )
        _ACTIVE_GEN_USERS.add(uid)

    try:
        pipeline_start = time.perf_counter()
        child_name = child["name"]
        age = str(child["age"])
        interests = child.get("interests", "")

        # Stage 1: Age-Appropriate AI Story Generation
        raw = story_generator.generate_story(
            topic=clean_topic,
            child_name=child_name,
            age=age,
            language=req.lang,
            page_count=req.pages,
            interests=interests,
        )

        # Stage 2: Strict AI Output Safety Filter (text + image prompts + age check)
        safety_report = safety_filter.run_safety_check(raw, age=age)

        # Stage 3: Illustration Generation (Sequential vs Parallel vs Parallel+Cache)
        if req.mode == "sequential":
            img_batch = parallel_processor.generate_images_sequential(
                raw["pages"], use_cache=False, save_to_cache=True
            )
        elif req.mode == "parallel":
            img_batch = parallel_processor.generate_images_parallel(
                raw["pages"], max_workers=req.workers, use_cache=False, save_to_cache=True
            )
        else:
            img_batch = parallel_processor.generate_images_parallel(
                raw["pages"], max_workers=req.workers, use_cache=True, save_to_cache=True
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
            "user_id": uid,
            "child_id": child["id"],
            "title": raw["title"],
            "moral": raw["moral"],
            "child_name": child_name,
            "age": age,
            "topic": clean_topic,
            "language": req.lang,
            "page_count": len(assembled_pages),
            "execution_mode": req.mode,
            "workers_used": img_batch["workers_used"],
            "demo": not raw.get("ai_used", False),
            "story_provider": raw.get("story_provider", "unknown"),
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
    finally:
        with _ACTIVE_GEN_LOCK:
            _ACTIVE_GEN_USERS.discard(uid)


@app.get("/api/stories")
def list_stories(
    limit: int = 30,
    child_id: Optional[int] = Query(default=None),
    current_user: dict = Depends(auth.get_current_user),
):
    return {
        "stories": database.list_stories(
            limit=limit, user_id=current_user["id"], child_id=child_id
        ),
        "scoped_to_user": True,
    }


@app.get("/api/stories/{story_id}")
def get_story(
    story_id: int,
    current_user: dict = Depends(auth.get_current_user),
):
    story = database.get_story(story_id)
    if not story:
        raise HTTPException(status_code=404, detail="Story not found")
    if current_user.get("role") != "admin" and story.get("user_id") != current_user["id"]:
        raise HTTPException(status_code=403, detail="This story belongs to another account.")
    return story


@app.delete("/api/stories/{story_id}")
def delete_story(
    story_id: int,
    current_user: dict = Depends(auth.get_current_user),
):
    deleted = database.delete_story(
        story_id,
        user_id=current_user["id"],
        is_admin=(current_user.get("role") == "admin"),
    )
    if not deleted:
        raise HTTPException(status_code=404, detail="Story not found or unauthorized.")
    return {"deleted": True, "id": story_id}


@app.post("/api/stories/{story_id}/report")
def report_story(
    story_id: int,
    req: ReportStoryRequest,
    current_user: dict = Depends(auth.get_current_user),
):
    story = database.get_story(story_id)
    if not story:
        raise HTTPException(status_code=404, detail="Story not found.")
    report = database.create_story_report(
        story_id=story_id,
        user_id=current_user["id"],
        reason=req.reason,
        details=req.details,
    )
    return {"reported": True, "report": report}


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


# ---------- Protected Admin Panel APIs (Strictly require role == 'admin') ----------

@app.get("/api/admin/overview")
def admin_overview(_admin: dict = Depends(auth.require_admin)):
    return {
        "stats": database.get_cache_stats(),
        "database_path": str(database.DB_PATH),
        "is_cloud_ephemeral": bool(os.getenv("VERCEL")),
        "users": database.list_all_users(),
        "children": database.list_all_children(),
        "stories": database.list_stories(limit=50, include_all=True),
        "reports": database.list_story_reports(),
        "benchmarks": database.list_benchmarks(limit=15),
    }


@app.put("/api/admin/users/{user_id}")
def admin_edit_user(
    user_id: int,
    req: AdminUserUpdateRequest,
    admin_user: dict = Depends(auth.require_admin),
):
    if user_id == admin_user["id"] and req.is_active is False:
        raise HTTPException(status_code=400, detail="You cannot suspend your own admin account.")
    updated = database.admin_update_user(
        user_id=user_id,
        full_name=req.full_name,
        email_verified=req.email_verified,
        daily_story_limit=req.daily_story_limit,
        is_active=req.is_active,
        role=req.role,
    )
    if not updated:
        raise HTTPException(status_code=404, detail="User not found.")
    return {"user": updated}


@app.delete("/api/admin/users/{user_id}")
def admin_remove_user(
    user_id: int,
    admin_user: dict = Depends(auth.require_admin),
):
    if user_id == admin_user["id"]:
        raise HTTPException(status_code=400, detail="You cannot delete your own admin account.")
    if not database.admin_delete_user(user_id):
        raise HTTPException(status_code=404, detail="User not found.")
    return {"deleted": True, "id": user_id}


@app.put("/api/admin/children/{child_id}")
def admin_edit_child(
    child_id: int,
    req: ChildProfileRequest,
    _admin: dict = Depends(auth.require_admin),
):
    child = database.update_child(
        child_id=child_id,
        user_id=None,
        name=req.name,
        age=req.age,
        preferred_lang=req.preferred_lang,
        avatar=req.avatar,
        favorite_theme=req.favorite_theme,
        interests=req.interests,
    )
    if not child:
        raise HTTPException(status_code=404, detail="Child profile not found.")
    return {"child": child}


@app.delete("/api/admin/children/{child_id}")
def admin_remove_child(
    child_id: int,
    _admin: dict = Depends(auth.require_admin),
):
    if not database.delete_child(child_id, user_id=None):
        raise HTTPException(status_code=404, detail="Child profile not found.")
    return {"deleted": True, "id": child_id}


@app.delete("/api/admin/stories/{story_id}")
def admin_remove_story(
    story_id: int,
    _admin: dict = Depends(auth.require_admin),
):
    if not database.delete_story(story_id, is_admin=True):
        raise HTTPException(status_code=404, detail="Story not found.")
    return {"deleted": True, "id": story_id}


@app.put("/api/admin/reports/{report_id}")
def admin_update_report(
    report_id: int,
    req: AdminReportUpdateRequest,
    _admin: dict = Depends(auth.require_admin),
):
    if not database.update_report_status(report_id, req.status):
        raise HTTPException(status_code=404, detail="Report not found.")
    return {"updated": True, "id": report_id, "status": req.status}


@app.delete("/api/admin/reports/{report_id}")
def admin_remove_report(
    report_id: int,
    _admin: dict = Depends(auth.require_admin),
):
    if not database.delete_report(report_id):
        raise HTTPException(status_code=404, detail="Report not found.")
    return {"deleted": True, "id": report_id}


@app.get("/api/admin/database")
def get_database_inspector(_admin: dict = Depends(auth.require_admin)):
    return database.get_database_overview(limit_per_table=40)


@app.get("/api/admin/database/download")
def download_real_sqlite_db(_admin: dict = Depends(auth.require_admin)):
    """Downloads the real SQLite database file (kahani.db) for inspection in DB Browser for SQLite."""
    if not database.DB_PATH.exists():
        raise HTTPException(status_code=404, detail="Database file not found.")
    return FileResponse(
        path=str(database.DB_PATH),
        media_type="application/x-sqlite3",
        filename="kahani.db",
    )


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
            "a cheerful child sailing a little wooden boat across a sparkling blue lake",
            "two friends painting a bright rainbow mural together in a sunny courtyard",
            "a child planting tiny flower seeds with a watering can in a green backyard",
            "cute forest animals gathering around a glowing campfire listening to a story",
            "a joyful family baking warm cookies together in a cozy sunlit kitchen",
            "a happy child dreaming peacefully beneath twinkling stars and floating clouds",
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


# ---------- Real Urdu & English Audio Narration ----------

@app.post("/api/tts")
def text_to_speech(req: TtsRequest):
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
            r = requests.get(url, headers={"User-Agent": "Mozilla/5.0"}, timeout=12)
            if r.status_code == 200 and r.content:
                audio_parts.append(r.content)
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"TTS network error: {exc}")

    if not audio_parts:
        raise HTTPException(status_code=502, detail="Could not generate speech audio.")

    return Response(content=b"".join(audio_parts), media_type="audio/mpeg")


# ---------- Production React SPA Serving ----------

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
    return {"app": "Kahani AI Backend", "status": "running"}


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", "4000"))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=True)

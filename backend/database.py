import json
import os
import sqlite3
import threading
import time
from pathlib import Path
from typing import Any, Optional

_DEFAULT_DB = (
    "/tmp/kahani.db"
    if os.getenv("VERCEL")
    else str(Path(__file__).resolve().parent / "kahani.db")
)
DB_PATH = Path(os.getenv("DATABASE_PATH", _DEFAULT_DB))
DB_PATH.parent.mkdir(parents=True, exist_ok=True)
_DB_LOCK = threading.Lock()

MAX_CHILDREN_PER_ACCOUNT = int(os.getenv("MAX_CHILDREN_PER_ACCOUNT", "4"))
DEFAULT_DAILY_STORY_LIMIT = int(os.getenv("DAILY_STORY_LIMIT", "2"))


def _connect() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def _ensure_column(conn: sqlite3.Connection, table: str, column: str, col_def: str) -> None:
    cols = {row["name"] for row in conn.execute(f"PRAGMA table_info({table})").fetchall()}
    if column not in cols:
        conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {col_def}")


def init_db() -> None:
    with _DB_LOCK:
        conn = _connect()
        try:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    full_name TEXT NOT NULL,
                    email TEXT NOT NULL UNIQUE,
                    password_hash TEXT NOT NULL,
                    role TEXT NOT NULL DEFAULT 'parent',
                    birth_year INTEGER NOT NULL DEFAULT 1995,
                    is_adult_confirmed INTEGER NOT NULL DEFAULT 1,
                    email_verified INTEGER NOT NULL DEFAULT 0,
                    verification_code TEXT,
                    verification_expires_at REAL,
                    daily_story_limit INTEGER NOT NULL DEFAULT 2,
                    is_active INTEGER NOT NULL DEFAULT 1,
                    created_at REAL NOT NULL
                );

                CREATE TABLE IF NOT EXISTS children (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id INTEGER NOT NULL,
                    name TEXT NOT NULL,
                    age TEXT NOT NULL DEFAULT '6',
                    preferred_lang TEXT NOT NULL DEFAULT 'English',
                    avatar TEXT NOT NULL DEFAULT 'star',
                    favorite_theme TEXT NOT NULL DEFAULT 'Honesty',
                    interests TEXT NOT NULL DEFAULT '',
                    created_at REAL NOT NULL,
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS stories (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id INTEGER,
                    child_id INTEGER,
                    title TEXT NOT NULL,
                    moral TEXT NOT NULL,
                    child_name TEXT NOT NULL,
                    age TEXT NOT NULL,
                    topic TEXT NOT NULL,
                    language TEXT NOT NULL,
                    page_count INTEGER NOT NULL,
                    execution_mode TEXT NOT NULL,
                    workers_used INTEGER NOT NULL DEFAULT 1,
                    safety_passed INTEGER NOT NULL DEFAULT 1,
                    safety_score INTEGER NOT NULL DEFAULT 100,
                    safety_report_json TEXT NOT NULL,
                    story_gen_time_sec REAL NOT NULL DEFAULT 0,
                    safety_time_sec REAL NOT NULL DEFAULT 0,
                    image_gen_time_sec REAL NOT NULL DEFAULT 0,
                    total_time_sec REAL NOT NULL DEFAULT 0,
                    metrics_json TEXT NOT NULL,
                    pages_json TEXT NOT NULL,
                    created_at REAL NOT NULL,
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
                    FOREIGN KEY (child_id) REFERENCES children(id) ON DELETE SET NULL
                );

                CREATE TABLE IF NOT EXISTS story_reports (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    story_id INTEGER NOT NULL,
                    user_id INTEGER NOT NULL,
                    reason TEXT NOT NULL,
                    details TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL DEFAULT 'open',
                    created_at REAL NOT NULL,
                    FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE,
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS image_cache (
                    prompt_hash TEXT PRIMARY KEY,
                    prompt TEXT NOT NULL,
                    file_path TEXT NOT NULL,
                    image_url TEXT NOT NULL,
                    provider TEXT NOT NULL,
                    created_at REAL NOT NULL,
                    hit_count INTEGER NOT NULL DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS benchmarks (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id INTEGER,
                    story_id INTEGER,
                    topic TEXT NOT NULL,
                    page_count INTEGER NOT NULL,
                    workers INTEGER NOT NULL,
                    seq_time_sec REAL NOT NULL,
                    par_time_sec REAL NOT NULL,
                    cached_time_sec REAL NOT NULL,
                    speedup REAL NOT NULL,
                    efficiency REAL NOT NULL,
                    amdahl_max_speedup REAL NOT NULL,
                    details_json TEXT NOT NULL,
                    created_at REAL NOT NULL
                );
                """
            )
            # Safe schema migrations for existing kahani.db files
            _ensure_column(conn, "users", "role", "TEXT NOT NULL DEFAULT 'parent'")
            _ensure_column(conn, "users", "birth_year", "INTEGER NOT NULL DEFAULT 1995")
            _ensure_column(conn, "users", "is_adult_confirmed", "INTEGER NOT NULL DEFAULT 1")
            _ensure_column(conn, "users", "email_verified", "INTEGER NOT NULL DEFAULT 0")
            _ensure_column(conn, "users", "verification_code", "TEXT")
            _ensure_column(conn, "users", "verification_expires_at", "REAL")
            _ensure_column(conn, "users", "daily_story_limit", f"INTEGER NOT NULL DEFAULT {DEFAULT_DAILY_STORY_LIMIT}")
            _ensure_column(conn, "users", "is_active", "INTEGER NOT NULL DEFAULT 1")
            _ensure_column(conn, "children", "interests", "TEXT NOT NULL DEFAULT ''")
            _ensure_column(conn, "stories", "user_id", "INTEGER")
            _ensure_column(conn, "stories", "child_id", "INTEGER")
            _ensure_column(conn, "benchmarks", "user_id", "INTEGER")
            conn.commit()
        finally:
            conn.close()


# ---------- Users (Parent & Admin Accounts) ----------

def _public_user(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "full_name": row["full_name"],
        "email": row["email"],
        "role": row["role"],
        "birth_year": row["birth_year"],
        "is_adult_confirmed": bool(row["is_adult_confirmed"]),
        "email_verified": bool(row["email_verified"]),
        "daily_story_limit": int(row["daily_story_limit"]),
        "is_active": bool(row["is_active"]),
        "created_at": row["created_at"],
    }


def ensure_default_admin(email: str, password_hash: str, full_name: str = "Kahani Admin") -> None:
    normalized = email.strip().lower()
    with _DB_LOCK:
        conn = _connect()
        try:
            row = conn.execute("SELECT id, role FROM users WHERE email = ?", (normalized,)).fetchone()
            if not row:
                conn.execute(
                    """
                    INSERT INTO users (
                        full_name, email, password_hash, role, birth_year,
                        is_adult_confirmed, email_verified, daily_story_limit, is_active, created_at
                    ) VALUES (?, ?, ?, 'admin', 1990, 1, 1, 50, 1, ?)
                    """,
                    (full_name, normalized, password_hash, time.time()),
                )
            elif row["role"] != "admin":
                conn.execute(
                    "UPDATE users SET role = 'admin', email_verified = 1, is_active = 1 WHERE id = ?",
                    (row["id"],),
                )
            conn.commit()
        finally:
            conn.close()


def create_user(
    full_name: str,
    email: str,
    password_hash: str,
    birth_year: int = 1995,
    verification_code: str = "",
    verification_expires_at: float = 0.0,
    role: str = "parent",
    auto_verify: bool = True,
) -> dict[str, Any]:
    normalized_email = email.strip().lower()
    with _DB_LOCK:
        conn = _connect()
        try:
            cur = conn.execute(
                """
                INSERT INTO users (
                    full_name, email, password_hash, role, birth_year,
                    is_adult_confirmed, email_verified, verification_code,
                    verification_expires_at, daily_story_limit, is_active, created_at
                ) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, 1, ?)
                """,
                (
                    full_name.strip(),
                    normalized_email,
                    password_hash,
                    role,
                    int(birth_year),
                    1 if auto_verify else 0,
                    None if auto_verify else verification_code,
                    None if auto_verify else verification_expires_at,
                    DEFAULT_DAILY_STORY_LIMIT,
                    time.time(),
                ),
            )
            conn.commit()
            row = conn.execute("SELECT * FROM users WHERE id = ?", (cur.lastrowid,)).fetchone()
            return _public_user(row)
        finally:
            conn.close()


def set_verification_code(user_id: int, code: str, expires_at: float) -> None:
    with _DB_LOCK:
        conn = _connect()
        try:
            conn.execute(
                "UPDATE users SET verification_code = ?, verification_expires_at = ? WHERE id = ?",
                (code, expires_at, user_id),
            )
            conn.commit()
        finally:
            conn.close()


def verify_user_email_code(user_id: int, code: str) -> tuple[bool, str]:
    with _DB_LOCK:
        conn = _connect()
        try:
            row = conn.execute(
                "SELECT email_verified, verification_code, verification_expires_at FROM users WHERE id = ?",
                (user_id,),
            ).fetchone()
            if not row:
                return False, "Account not found."
            if row["email_verified"]:
                return True, "Email is already verified."
            if not row["verification_code"] or str(row["verification_code"]).strip() != code.strip():
                return False, "Incorrect verification code."
            if row["verification_expires_at"] and float(row["verification_expires_at"]) < time.time():
                return False, "Verification code has expired. Please request a new code."
            conn.execute(
                "UPDATE users SET email_verified = 1, verification_code = NULL, verification_expires_at = NULL WHERE id = ?",
                (user_id,),
            )
            conn.commit()
            return True, "Email verified successfully."
        finally:
            conn.close()


def get_user_with_password_by_email(email: str) -> Optional[dict[str, Any]]:
    normalized_email = email.strip().lower()
    with _DB_LOCK:
        conn = _connect()
        try:
            row = conn.execute(
                "SELECT * FROM users WHERE email = ?", (normalized_email,)
            ).fetchone()
            return dict(row) if row else None
        finally:
            conn.close()


def count_user_stories_today(user_id: int) -> int:
    since = time.time() - 86400
    with _DB_LOCK:
        conn = _connect()
        try:
            row = conn.execute(
                "SELECT COUNT(*) AS c FROM stories WHERE user_id = ? AND created_at >= ?",
                (user_id, since),
            ).fetchone()
            return int(row["c"])
        finally:
            conn.close()


def get_user_by_id(user_id: int) -> Optional[dict[str, Any]]:
    since = time.time() - 86400
    with _DB_LOCK:
        conn = _connect()
        try:
            row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
            if not row:
                return None
            user = _public_user(row)
            user["children_count"] = int(
                conn.execute("SELECT COUNT(*) AS c FROM children WHERE user_id = ?", (user_id,)).fetchone()["c"]
            )
            user["stories_count"] = int(
                conn.execute("SELECT COUNT(*) AS c FROM stories WHERE user_id = ?", (user_id,)).fetchone()["c"]
            )
            user["stories_today"] = int(
                conn.execute(
                    "SELECT COUNT(*) AS c FROM stories WHERE user_id = ? AND created_at >= ?",
                    (user_id, since),
                ).fetchone()["c"]
            )
            user["max_children"] = MAX_CHILDREN_PER_ACCOUNT
            return user
        finally:
            conn.close()


def list_all_users() -> list[dict[str, Any]]:
    since = time.time() - 86400
    with _DB_LOCK:
        conn = _connect()
        try:
            rows = conn.execute("SELECT * FROM users ORDER BY id DESC").fetchall()
            out = []
            for row in rows:
                u = _public_user(row)
                uid = row["id"]
                u["children_count"] = int(
                    conn.execute("SELECT COUNT(*) AS c FROM children WHERE user_id = ?", (uid,)).fetchone()["c"]
                )
                u["stories_count"] = int(
                    conn.execute("SELECT COUNT(*) AS c FROM stories WHERE user_id = ?", (uid,)).fetchone()["c"]
                )
                u["stories_today"] = int(
                    conn.execute(
                        "SELECT COUNT(*) AS c FROM stories WHERE user_id = ? AND created_at >= ?",
                        (uid, since),
                    ).fetchone()["c"]
                )
                u["password_preview"] = (row["password_hash"] or "")[:26] + "..."
                out.append(u)
            return out
        finally:
            conn.close()


def admin_update_user(
    user_id: int,
    full_name: Optional[str] = None,
    email_verified: Optional[bool] = None,
    daily_story_limit: Optional[int] = None,
    is_active: Optional[bool] = None,
    role: Optional[str] = None,
) -> Optional[dict[str, Any]]:
    with _DB_LOCK:
        conn = _connect()
        try:
            row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
            if not row:
                return None
            conn.execute(
                """
                UPDATE users
                SET full_name = ?, email_verified = ?, daily_story_limit = ?, is_active = ?, role = ?
                WHERE id = ?
                """,
                (
                    full_name.strip() if full_name is not None else row["full_name"],
                    int(email_verified) if email_verified is not None else row["email_verified"],
                    int(daily_story_limit) if daily_story_limit is not None else row["daily_story_limit"],
                    int(is_active) if is_active is not None else row["is_active"],
                    role if role in ("parent", "admin") else row["role"],
                    user_id,
                ),
            )
            conn.commit()
        finally:
            conn.close()
    return get_user_by_id(user_id)


def admin_delete_user(user_id: int) -> bool:
    with _DB_LOCK:
        conn = _connect()
        try:
            cur = conn.execute("DELETE FROM users WHERE id = ?", (user_id,))
            conn.commit()
            return cur.rowcount > 0
        finally:
            conn.close()


# ---------- Children Profiles ----------

def _row_to_child(row: sqlite3.Row) -> dict[str, Any]:
    keys = row.keys()
    return {
        "id": row["id"],
        "user_id": row["user_id"],
        "parent_email": row["parent_email"] if "parent_email" in keys else None,
        "name": row["name"],
        "age": row["age"],
        "preferred_lang": row["preferred_lang"],
        "avatar": row["avatar"],
        "favorite_theme": row["favorite_theme"],
        "interests": row["interests"] if "interests" in keys else "",
        "story_count": row["story_count"] if "story_count" in keys else 0,
        "created_at": row["created_at"],
    }


def count_children(user_id: int) -> int:
    with _DB_LOCK:
        conn = _connect()
        try:
            return int(
                conn.execute("SELECT COUNT(*) AS c FROM children WHERE user_id = ?", (user_id,)).fetchone()["c"]
            )
        finally:
            conn.close()


def create_child(
    user_id: int,
    name: str,
    age: str = "6",
    preferred_lang: str = "English",
    avatar: str = "star",
    favorite_theme: str = "Honesty",
    interests: str = "",
) -> dict[str, Any]:
    with _DB_LOCK:
        conn = _connect()
        try:
            cur = conn.execute(
                """
                INSERT INTO children (user_id, name, age, preferred_lang, avatar, favorite_theme, interests, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    user_id,
                    name.strip(),
                    str(age).strip() or "6",
                    preferred_lang,
                    avatar or "star",
                    favorite_theme.strip() or "Honesty",
                    interests.strip()[:120],
                    time.time(),
                ),
            )
            conn.commit()
            row = conn.execute(
                "SELECT *, 0 AS story_count FROM children WHERE id = ?", (cur.lastrowid,)
            ).fetchone()
            return _row_to_child(row)
        finally:
            conn.close()


def list_children(user_id: int) -> list[dict[str, Any]]:
    with _DB_LOCK:
        conn = _connect()
        try:
            rows = conn.execute(
                """
                SELECT c.*, COUNT(s.id) AS story_count
                FROM children c
                LEFT JOIN stories s ON s.child_id = c.id
                WHERE c.user_id = ?
                GROUP BY c.id
                ORDER BY c.created_at DESC
                """,
                (user_id,),
            ).fetchall()
            return [_row_to_child(r) for r in rows]
        finally:
            conn.close()


def list_all_children() -> list[dict[str, Any]]:
    with _DB_LOCK:
        conn = _connect()
        try:
            rows = conn.execute(
                """
                SELECT c.*, u.email AS parent_email, COUNT(s.id) AS story_count
                FROM children c
                LEFT JOIN users u ON u.id = c.user_id
                LEFT JOIN stories s ON s.child_id = c.id
                GROUP BY c.id
                ORDER BY c.id DESC
                """
            ).fetchall()
            return [_row_to_child(r) for r in rows]
        finally:
            conn.close()


def get_child(child_id: int, user_id: int) -> Optional[dict[str, Any]]:
    with _DB_LOCK:
        conn = _connect()
        try:
            row = conn.execute(
                """
                SELECT c.*, COUNT(s.id) AS story_count
                FROM children c
                LEFT JOIN stories s ON s.child_id = c.id
                WHERE c.id = ? AND c.user_id = ?
                GROUP BY c.id
                """,
                (child_id, user_id),
            ).fetchone()
            return _row_to_child(row) if row else None
        finally:
            conn.close()


def update_child(
    child_id: int,
    user_id: Optional[int],
    name: str,
    age: str,
    preferred_lang: str,
    avatar: str,
    favorite_theme: str,
    interests: str = "",
) -> Optional[dict[str, Any]]:
    with _DB_LOCK:
        conn = _connect()
        try:
            if user_id is not None:
                cur = conn.execute(
                    """
                    UPDATE children
                    SET name = ?, age = ?, preferred_lang = ?, avatar = ?, favorite_theme = ?, interests = ?
                    WHERE id = ? AND user_id = ?
                    """,
                    (
                        name.strip(),
                        str(age).strip() or "6",
                        preferred_lang,
                        avatar or "star",
                        favorite_theme.strip() or "Honesty",
                        interests.strip()[:120],
                        child_id,
                        user_id,
                    ),
                )
            else:
                cur = conn.execute(
                    """
                    UPDATE children
                    SET name = ?, age = ?, preferred_lang = ?, avatar = ?, favorite_theme = ?, interests = ?
                    WHERE id = ?
                    """,
                    (
                        name.strip(),
                        str(age).strip() or "6",
                        preferred_lang,
                        avatar or "star",
                        favorite_theme.strip() or "Honesty",
                        interests.strip()[:120],
                        child_id,
                    ),
                )
            conn.commit()
            if cur.rowcount == 0:
                return None
            row = conn.execute(
                """
                SELECT c.*, COUNT(s.id) AS story_count
                FROM children c
                LEFT JOIN stories s ON s.child_id = c.id
                WHERE c.id = ?
                GROUP BY c.id
                """,
                (child_id,),
            ).fetchone()
            return _row_to_child(row) if row else None
        finally:
            conn.close()


def delete_child(child_id: int, user_id: Optional[int] = None) -> bool:
    with _DB_LOCK:
        conn = _connect()
        try:
            if user_id is not None:
                cur = conn.execute(
                    "DELETE FROM children WHERE id = ? AND user_id = ?", (child_id, user_id)
                )
            else:
                cur = conn.execute("DELETE FROM children WHERE id = ?", (child_id,))
            conn.commit()
            return cur.rowcount > 0
        finally:
            conn.close()


# ---------- Stories ----------

def save_story(story: dict[str, Any]) -> int:
    with _DB_LOCK:
        conn = _connect()
        try:
            safety = story.get("safety", {})
            metrics = story.get("metrics", {})
            cur = conn.execute(
                """
                INSERT INTO stories (
                    user_id, child_id, title, moral, child_name, age, topic, language, page_count,
                    execution_mode, workers_used, safety_passed, safety_score,
                    safety_report_json, story_gen_time_sec, safety_time_sec,
                    image_gen_time_sec, total_time_sec, metrics_json, pages_json, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    story.get("user_id"),
                    story.get("child_id"),
                    story["title"],
                    story["moral"],
                    story.get("child_name", ""),
                    str(story.get("age", "6")),
                    story.get("topic", ""),
                    story.get("language", "English"),
                    len(story.get("pages", [])),
                    metrics.get("execution_mode", "parallel"),
                    int(metrics.get("workers_used", 1)),
                    1 if safety.get("passed", True) else 0,
                    int(safety.get("score", 100)),
                    json.dumps(safety, ensure_ascii=False),
                    float(metrics.get("story_gen_time_sec", 0.0)),
                    float(metrics.get("safety_time_sec", 0.0)),
                    float(metrics.get("image_gen_time_sec", 0.0)),
                    float(metrics.get("total_time_sec", 0.0)),
                    json.dumps(metrics, ensure_ascii=False),
                    json.dumps(story.get("pages", []), ensure_ascii=False),
                    time.time(),
                ),
            )
            conn.commit()
            return int(cur.lastrowid)
        finally:
            conn.close()


def _row_to_story(row: sqlite3.Row) -> dict[str, Any]:
    pages = json.loads(row["pages_json"])
    keys = row.keys()
    return {
        "id": row["id"],
        "user_id": row["user_id"],
        "child_id": row["child_id"],
        "owner_email": row["owner_email"] if "owner_email" in keys else None,
        "title": row["title"],
        "moral": row["moral"],
        "child_name": row["child_name"],
        "age": row["age"],
        "topic": row["topic"],
        "language": row["language"],
        "page_count": row["page_count"],
        "execution_mode": row["execution_mode"],
        "workers_used": row["workers_used"],
        "safety": json.loads(row["safety_report_json"]),
        "metrics": json.loads(row["metrics_json"]),
        "pages": pages,
        "coverUrl": pages[0].get("imageUrl") if pages else None,
        "created_at": row["created_at"],
    }


def list_stories(
    limit: int = 30,
    user_id: Optional[int] = None,
    child_id: Optional[int] = None,
    include_all: bool = False,
) -> list[dict[str, Any]]:
    with _DB_LOCK:
        conn = _connect()
        try:
            if include_all:
                rows = conn.execute(
                    """
                    SELECT s.*, u.email AS owner_email
                    FROM stories s
                    LEFT JOIN users u ON u.id = s.user_id
                    ORDER BY s.created_at DESC LIMIT ?
                    """,
                    (limit,),
                ).fetchall()
            elif user_id is not None and child_id is not None:
                rows = conn.execute(
                    "SELECT * FROM stories WHERE user_id = ? AND child_id = ? ORDER BY created_at DESC LIMIT ?",
                    (user_id, child_id, limit),
                ).fetchall()
            elif user_id is not None:
                rows = conn.execute(
                    "SELECT * FROM stories WHERE user_id = ? ORDER BY created_at DESC LIMIT ?",
                    (user_id, limit),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM stories WHERE user_id IS NULL ORDER BY created_at DESC LIMIT ?",
                    (limit,),
                ).fetchall()
            return [_row_to_story(r) for r in rows]
        finally:
            conn.close()


def get_story(story_id: int) -> Optional[dict[str, Any]]:
    with _DB_LOCK:
        conn = _connect()
        try:
            row = conn.execute("SELECT * FROM stories WHERE id = ?", (story_id,)).fetchone()
            return _row_to_story(row) if row else None
        finally:
            conn.close()


def delete_story(story_id: int, user_id: Optional[int] = None, is_admin: bool = False) -> bool:
    with _DB_LOCK:
        conn = _connect()
        try:
            if is_admin:
                cur = conn.execute("DELETE FROM stories WHERE id = ?", (story_id,))
            elif user_id is not None:
                cur = conn.execute(
                    "DELETE FROM stories WHERE id = ? AND user_id = ?",
                    (story_id, user_id),
                )
            else:
                return False
            conn.commit()
            return cur.rowcount > 0
        finally:
            conn.close()


# ---------- Story Reports ----------

def create_story_report(story_id: int, user_id: int, reason: str, details: str = "") -> dict[str, Any]:
    with _DB_LOCK:
        conn = _connect()
        try:
            cur = conn.execute(
                """
                INSERT INTO story_reports (story_id, user_id, reason, details, status, created_at)
                VALUES (?, ?, ?, ?, 'open', ?)
                """,
                (story_id, user_id, reason.strip()[:80], details.strip()[:400], time.time()),
            )
            conn.commit()
            row = conn.execute("SELECT * FROM story_reports WHERE id = ?", (cur.lastrowid,)).fetchone()
            return dict(row)
        finally:
            conn.close()


def list_story_reports() -> list[dict[str, Any]]:
    with _DB_LOCK:
        conn = _connect()
        try:
            rows = conn.execute(
                """
                SELECT r.*, s.title AS story_title, u.email AS reporter_email
                FROM story_reports r
                LEFT JOIN stories s ON s.id = r.story_id
                LEFT JOIN users u ON u.id = r.user_id
                ORDER BY r.created_at DESC
                """
            ).fetchall()
            return [dict(r) for r in rows]
        finally:
            conn.close()


def update_report_status(report_id: int, status: str) -> bool:
    with _DB_LOCK:
        conn = _connect()
        try:
            cur = conn.execute(
                "UPDATE story_reports SET status = ? WHERE id = ?", (status, report_id)
            )
            conn.commit()
            return cur.rowcount > 0
        finally:
            conn.close()


def delete_report(report_id: int) -> bool:
    with _DB_LOCK:
        conn = _connect()
        try:
            cur = conn.execute("DELETE FROM story_reports WHERE id = ?", (report_id,))
            conn.commit()
            return cur.rowcount > 0
        finally:
            conn.close()


# ---------- Image Cache ----------

def get_cached_image(prompt_hash: str) -> Optional[dict[str, Any]]:
    with _DB_LOCK:
        conn = _connect()
        try:
            row = conn.execute(
                "SELECT * FROM image_cache WHERE prompt_hash = ?", (prompt_hash,)
            ).fetchone()
            if not row:
                return None
            file_path = Path(row["file_path"])
            if not file_path.exists():
                conn.execute("DELETE FROM image_cache WHERE prompt_hash = ?", (prompt_hash,))
                conn.commit()
                return None
            conn.execute(
                "UPDATE image_cache SET hit_count = hit_count + 1 WHERE prompt_hash = ?",
                (prompt_hash,),
            )
            conn.commit()
            return {
                "prompt_hash": row["prompt_hash"],
                "file_path": str(file_path),
                "image_url": row["image_url"],
                "provider": row["provider"],
                "hit_count": row["hit_count"] + 1,
            }
        finally:
            conn.close()


def save_cached_image(
    prompt_hash: str, prompt: str, file_path: str, image_url: str, provider: str
) -> None:
    with _DB_LOCK:
        conn = _connect()
        try:
            conn.execute(
                """
                INSERT INTO image_cache (prompt_hash, prompt, file_path, image_url, provider, created_at, hit_count)
                VALUES (?, ?, ?, ?, ?, ?, 0)
                ON CONFLICT(prompt_hash) DO UPDATE SET
                    file_path = excluded.file_path,
                    image_url = excluded.image_url,
                    provider = excluded.provider
                """,
                (prompt_hash, prompt, file_path, image_url, provider, time.time()),
            )
            conn.commit()
        finally:
            conn.close()


def get_cache_stats() -> dict[str, int]:
    with _DB_LOCK:
        conn = _connect()
        try:
            row = conn.execute(
                "SELECT COUNT(*) AS entries, COALESCE(SUM(hit_count), 0) AS total_hits FROM image_cache"
            ).fetchone()
            stories_count = conn.execute("SELECT COUNT(*) AS c FROM stories").fetchone()["c"]
            bench_count = conn.execute("SELECT COUNT(*) AS c FROM benchmarks").fetchone()["c"]
            users_count = conn.execute("SELECT COUNT(*) AS c FROM users").fetchone()["c"]
            children_count = conn.execute("SELECT COUNT(*) AS c FROM children").fetchone()["c"]
            open_reports = conn.execute(
                "SELECT COUNT(*) AS c FROM story_reports WHERE status = 'open'"
            ).fetchone()["c"]
            return {
                "cached_images": int(row["entries"]),
                "cache_hits": int(row["total_hits"]),
                "saved_stories": int(stories_count),
                "saved_benchmarks": int(bench_count),
                "registered_parents": int(users_count),
                "child_profiles": int(children_count),
                "open_reports": int(open_reports),
            }
        finally:
            conn.close()


def clear_image_cache() -> int:
    with _DB_LOCK:
        conn = _connect()
        try:
            rows = conn.execute("SELECT file_path FROM image_cache").fetchall()
            removed = 0
            for r in rows:
                p = Path(r["file_path"])
                if p.exists():
                    try:
                        p.unlink()
                    except OSError:
                        pass
                removed += 1
            conn.execute("DELETE FROM image_cache")
            conn.commit()
            return removed
        finally:
            conn.close()


# ---------- Benchmarks ----------

def save_benchmark(result: dict[str, Any], user_id: Optional[int] = None) -> int:
    with _DB_LOCK:
        conn = _connect()
        try:
            cur = conn.execute(
                """
                INSERT INTO benchmarks (
                    user_id, story_id, topic, page_count, workers,
                    seq_time_sec, par_time_sec, cached_time_sec,
                    speedup, efficiency, amdahl_max_speedup,
                    details_json, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    user_id,
                    result.get("story_id"),
                    result.get("topic", "Benchmark"),
                    int(result.get("page_count", 4)),
                    int(result.get("workers", 4)),
                    float(result["summary"]["sequential_time_sec"]),
                    float(result["summary"]["parallel_time_sec"]),
                    float(result["summary"]["parallel_cached_time_sec"]),
                    float(result["summary"]["image_speedup"]),
                    float(result["summary"]["efficiency_percent"]),
                    float(result["amdahl"]["theoretical_speedup_n_workers"]),
                    json.dumps(result, ensure_ascii=False),
                    time.time(),
                ),
            )
            conn.commit()
            return int(cur.lastrowid)
        finally:
            conn.close()


def list_benchmarks(limit: int = 15) -> list[dict[str, Any]]:
    with _DB_LOCK:
        conn = _connect()
        try:
            rows = conn.execute(
                "SELECT * FROM benchmarks ORDER BY created_at DESC LIMIT ?", (limit,)
            ).fetchall()
            out = []
            for r in rows:
                item = json.loads(r["details_json"])
                item["id"] = r["id"]
                item["created_at"] = r["created_at"]
                out.append(item)
            return out
        finally:
            conn.close()


def get_database_overview(limit_per_table: int = 30) -> dict[str, Any]:
    with _DB_LOCK:
        conn = _connect()
        try:
            table_specs = [
                (
                    "users",
                    "Parent & Admin Accounts",
                    "SELECT id, full_name, email, role, birth_year, email_verified, daily_story_limit, is_active, substr(password_hash, 1, 26) || '...' AS password_hash, datetime(created_at, 'unixepoch', 'localtime') AS created_at FROM users ORDER BY id DESC LIMIT ?",
                ),
                (
                    "children",
                    "Child Profiles",
                    "SELECT id, user_id, name, age, preferred_lang, favorite_theme, interests, datetime(created_at, 'unixepoch', 'localtime') AS created_at FROM children ORDER BY id DESC LIMIT ?",
                ),
                (
                    "stories",
                    "Generated Storybooks",
                    "SELECT id, user_id, child_id, title, child_name, age, language, page_count, execution_mode, safety_score, round(total_time_sec, 2) AS total_sec, datetime(created_at, 'unixepoch', 'localtime') AS created_at FROM stories ORDER BY id DESC LIMIT ?",
                ),
                (
                    "story_reports",
                    "User Content Reports",
                    "SELECT id, story_id, user_id, reason, details, status, datetime(created_at, 'unixepoch', 'localtime') AS created_at FROM story_reports ORDER BY id DESC LIMIT ?",
                ),
                (
                    "image_cache",
                    "PDC Image Cache",
                    "SELECT prompt_hash, substr(prompt, 1, 55) AS prompt_preview, provider, hit_count, datetime(created_at, 'unixepoch', 'localtime') AS created_at FROM image_cache ORDER BY created_at DESC LIMIT ?",
                ),
                (
                    "benchmarks",
                    "PDC Benchmarks",
                    "SELECT id, topic, page_count, workers, round(seq_time_sec, 2) AS v1_seq_s, round(par_time_sec, 2) AS v2_par_s, round(cached_time_sec, 3) AS v3_cache_s, speedup, efficiency, datetime(created_at, 'unixepoch', 'localtime') AS created_at FROM benchmarks ORDER BY id DESC LIMIT ?",
                ),
            ]
            tables_out = []
            for name, label, query in table_specs:
                total = int(conn.execute(f"SELECT COUNT(*) AS c FROM {name}").fetchone()["c"])
                rows = [dict(r) for r in conn.execute(query, (limit_per_table,)).fetchall()]
                cols = (
                    list(rows[0].keys())
                    if rows
                    else [c["name"] for c in conn.execute(f"PRAGMA table_info({name})").fetchall()]
                )
                tables_out.append(
                    {
                        "name": name,
                        "label": label,
                        "row_count": total,
                        "columns": cols,
                        "rows": rows,
                    }
                )
            return {
                "engine": "SQLite 3",
                "database_path": str(DB_PATH),
                "is_cloud_ephemeral": bool(os.getenv("VERCEL")),
                "tables": tables_out,
            }
        finally:
            conn.close()

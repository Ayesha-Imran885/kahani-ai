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
                    created_at REAL NOT NULL
                );

                CREATE TABLE IF NOT EXISTS children (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id INTEGER NOT NULL,
                    name TEXT NOT NULL,
                    age TEXT NOT NULL DEFAULT '6',
                    preferred_lang TEXT NOT NULL DEFAULT 'English',
                    avatar TEXT NOT NULL DEFAULT '🌟',
                    favorite_theme TEXT NOT NULL DEFAULT 'Honesty',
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
            # Safe schema migrations if an older kahani.db already exists
            _ensure_column(conn, "stories", "user_id", "INTEGER")
            _ensure_column(conn, "stories", "child_id", "INTEGER")
            _ensure_column(conn, "benchmarks", "user_id", "INTEGER")
            conn.commit()
        finally:
            conn.close()


# ---------- Users (Parent Accounts) ----------

def _public_user(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "full_name": row["full_name"],
        "email": row["email"],
        "created_at": row["created_at"],
    }


def create_user(full_name: str, email: str, password_hash: str) -> dict[str, Any]:
    normalized_email = email.strip().lower()
    with _DB_LOCK:
        conn = _connect()
        try:
            cur = conn.execute(
                "INSERT INTO users (full_name, email, password_hash, created_at) VALUES (?, ?, ?, ?)",
                (full_name.strip(), normalized_email, password_hash, time.time()),
            )
            conn.commit()
            row = conn.execute("SELECT * FROM users WHERE id = ?", (cur.lastrowid,)).fetchone()
            return _public_user(row)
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


def get_user_by_id(user_id: int) -> Optional[dict[str, Any]]:
    with _DB_LOCK:
        conn = _connect()
        try:
            row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
            if not row:
                return None
            user = _public_user(row)
            user["children_count"] = conn.execute(
                "SELECT COUNT(*) AS c FROM children WHERE user_id = ?", (user_id,)
            ).fetchone()["c"]
            user["stories_count"] = conn.execute(
                "SELECT COUNT(*) AS c FROM stories WHERE user_id = ?", (user_id,)
            ).fetchone()["c"]
            return user
        finally:
            conn.close()


# ---------- Children Profiles ----------

def _row_to_child(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "user_id": row["user_id"],
        "name": row["name"],
        "age": row["age"],
        "preferred_lang": row["preferred_lang"],
        "avatar": row["avatar"],
        "favorite_theme": row["favorite_theme"],
        "story_count": row["story_count"] if "story_count" in row.keys() else 0,
        "created_at": row["created_at"],
    }


def create_child(
    user_id: int,
    name: str,
    age: str = "6",
    preferred_lang: str = "English",
    avatar: str = "🌟",
    favorite_theme: str = "Honesty",
) -> dict[str, Any]:
    with _DB_LOCK:
        conn = _connect()
        try:
            cur = conn.execute(
                """
                INSERT INTO children (user_id, name, age, preferred_lang, avatar, favorite_theme, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    user_id,
                    name.strip(),
                    str(age).strip() or "6",
                    preferred_lang,
                    avatar or "🌟",
                    favorite_theme.strip() or "Honesty",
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
    user_id: int,
    name: str,
    age: str,
    preferred_lang: str,
    avatar: str,
    favorite_theme: str,
) -> Optional[dict[str, Any]]:
    with _DB_LOCK:
        conn = _connect()
        try:
            cur = conn.execute(
                """
                UPDATE children
                SET name = ?, age = ?, preferred_lang = ?, avatar = ?, favorite_theme = ?
                WHERE id = ? AND user_id = ?
                """,
                (
                    name.strip(),
                    str(age).strip() or "6",
                    preferred_lang,
                    avatar or "🌟",
                    favorite_theme.strip() or "Honesty",
                    child_id,
                    user_id,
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
                WHERE c.id = ? AND c.user_id = ?
                GROUP BY c.id
                """,
                (child_id, user_id),
            ).fetchone()
            return _row_to_child(row)
        finally:
            conn.close()


def delete_child(child_id: int, user_id: int) -> bool:
    with _DB_LOCK:
        conn = _connect()
        try:
            cur = conn.execute(
                "DELETE FROM children WHERE id = ? AND user_id = ?", (child_id, user_id)
            )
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
    return {
        "id": row["id"],
        "user_id": row["user_id"],
        "child_id": row["child_id"],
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
) -> list[dict[str, Any]]:
    with _DB_LOCK:
        conn = _connect()
        try:
            if user_id is not None and child_id is not None:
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


def delete_story(story_id: int, user_id: Optional[int] = None) -> bool:
    with _DB_LOCK:
        conn = _connect()
        try:
            if user_id is not None:
                cur = conn.execute(
                    "DELETE FROM stories WHERE id = ? AND (user_id = ? OR user_id IS NULL)",
                    (story_id, user_id),
                )
            else:
                cur = conn.execute(
                    "DELETE FROM stories WHERE id = ? AND user_id IS NULL", (story_id,)
                )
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
            return {
                "cached_images": int(row["entries"]),
                "cache_hits": int(row["total_hits"]),
                "saved_stories": int(stories_count),
                "saved_benchmarks": int(bench_count),
                "registered_parents": int(users_count),
                "child_profiles": int(children_count),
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

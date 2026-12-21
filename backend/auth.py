import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from typing import Any, Optional

from fastapi import Depends, Header, HTTPException

import database

_FALLBACK_SECRET = None
TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7  # 7 days


def _get_secret() -> bytes:
    global _FALLBACK_SECRET
    env_secret = os.getenv("SECRET_KEY", "").strip()
    if env_secret:
        return env_secret.encode("utf-8")
    if _FALLBACK_SECRET is None:
        seed = f"kahani-ai-local-{os.path.abspath(__file__)}"
        _FALLBACK_SECRET = hashlib.sha256(seed.encode("utf-8")).hexdigest()
    return _FALLBACK_SECRET.encode("utf-8")


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    iterations = 200_000
    dk = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), bytes.fromhex(salt), iterations
    )
    return f"pbkdf2_sha256${iterations}${salt}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        algo, iters_str, salt, expected_hex = stored_hash.split("$")
        if algo != "pbkdf2_sha256":
            return False
        dk = hashlib.pbkdf2_hmac(
            "sha256",
            password.encode("utf-8"),
            bytes.fromhex(salt),
            int(iters_str),
        )
        return hmac.compare_digest(dk.hex(), expected_hex)
    except Exception:
        return False


def generate_verification_code() -> tuple[str, float]:
    code = f"{secrets.randbelow(900000) + 100000}"
    expires_at = time.time() + 60 * 30  # 30 minutes
    return code, expires_at


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + padding)


def create_access_token(user_id: int, email: str, role: str = "parent") -> str:
    header = _b64url_encode(json.dumps({"alg": "HS256", "typ": "JWT"}).encode("utf-8"))
    now = int(time.time())
    payload_obj = {
        "sub": user_id,
        "email": email,
        "role": role,
        "iat": now,
        "exp": now + TOKEN_TTL_SECONDS,
    }
    payload = _b64url_encode(json.dumps(payload_obj).encode("utf-8"))
    signing_input = f"{header}.{payload}".encode("ascii")
    sig = hmac.new(_get_secret(), signing_input, hashlib.sha256).digest()
    return f"{header}.{payload}.{_b64url_encode(sig)}"


def decode_access_token(token: str) -> dict[str, Any]:
    try:
        header_b64, payload_b64, sig_b64 = token.split(".")
        signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
        expected_sig = hmac.new(_get_secret(), signing_input, hashlib.sha256).digest()
        actual_sig = _b64url_decode(sig_b64)
        if not hmac.compare_digest(expected_sig, actual_sig):
            raise ValueError("Invalid token signature")
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(time.time()):
            raise ValueError("Token expired")
        return payload
    except Exception as exc:
        raise HTTPException(status_code=401, detail=f"Invalid or expired session: {exc}")


def _extract_bearer(authorization: Optional[str]) -> Optional[str]:
    if not authorization:
        return None
    parts = authorization.strip().split(" ", 1)
    if len(parts) == 2 and parts[0].lower() == "bearer" and parts[1].strip():
        return parts[1].strip()
    return None


def get_optional_user(authorization: Optional[str] = Header(default=None)) -> Optional[dict[str, Any]]:
    token = _extract_bearer(authorization)
    if not token:
        return None
    try:
        payload = decode_access_token(token)
        user = database.get_user_by_id(int(payload["sub"]))
        if user and not user.get("is_active", True):
            return None
        return user
    except HTTPException:
        return None


def get_current_user(authorization: Optional[str] = Header(default=None)) -> dict[str, Any]:
    token = _extract_bearer(authorization)
    if not token:
        raise HTTPException(status_code=401, detail="Please log in to continue.")
    payload = decode_access_token(token)
    user = database.get_user_by_id(int(payload["sub"]))
    if not user:
        raise HTTPException(status_code=401, detail="Account no longer exists.")
    if not user.get("is_active", True):
        raise HTTPException(status_code=403, detail="This account has been suspended by an administrator.")
    return user


def require_admin(current_user: dict = Depends(get_current_user)) -> dict[str, Any]:
    if current_user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Administrator access required.")
    return current_user

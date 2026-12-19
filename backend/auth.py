"""
===============================================================================
BillBuddy AI — Firebase ID Token Verification Module
===============================================================================
Feature Overview:
    Verifies Firebase Authentication ID tokens sent via the HTTP Authorization
    header (`Authorization: Bearer <id_token>`) on every protected FastAPI
    endpoint using `firebase-admin` (`auth.verify_id_token`).

Use Cases:
    1. Protected API Gate: Ensures unauthenticated callers cannot invoke
       `/api/extract` (or later fault assessment endpoints) and incur Gemini
       API usage.
    2. Zero Server-Side Firestore Access: Initializes Firebase Admin purely
       for JWT signature and claim verification (`auth.verify_id_token`) without
       requiring IAM credentials for Firestore or Auth user management.
    3. Clear Auth Errors: Returns HTTP 401 responses with actionable messages
       when a token is missing, malformed, expired, or invalid.
===============================================================================
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

import firebase_admin
from fastapi import Header, HTTPException, status
from firebase_admin import auth as firebase_auth

from .config import FIREBASE_PROJECT_ID
from .logger import log_function_call, logger


@dataclass(frozen=True)
class AuthenticatedUser:
    """Verified identity extracted from a Firebase ID token."""

    uid: str
    email: Optional[str] = None
    name: Optional[str] = None


def _resolve_project_id() -> Optional[str]:
    """Resolve the Firebase project ID from environment or applet config JSON.

    Returns:
        The Firebase project ID string if found, otherwise None.
    """
    if FIREBASE_PROJECT_ID:
        return FIREBASE_PROJECT_ID

    config_path = Path(__file__).resolve().parent.parent / "firebase-applet-config.json"
    if config_path.exists():
        try:
            data = json.loads(config_path.read_text(encoding="utf-8"))
            project_id = str(data.get("projectId", "")).strip()
            if project_id:
                return project_id
        except Exception as exc:  # noqa: BLE001
            logger.error("Failed reading firebase-applet-config.json: %s", exc)
    return None


def ensure_firebase_app() -> firebase_admin.App:
    """Lazily initialize the default Firebase Admin app for ID token verification.

    Uses projectId option only — does not access Firestore or IAM-backed APIs.

    Returns:
        Initialized firebase_admin.App instance.
    """
    log_function_call("ensure_firebase_app")
    if firebase_admin._apps:  # noqa: SLF001
        return firebase_admin.get_app()

    project_id = _resolve_project_id()
    options = {"projectId": project_id} if project_id else None
    logger.info("Initializing firebase_admin for ID token verification (projectId=%s)", project_id)
    return firebase_admin.initialize_app(options=options)


def verify_firebase_id_token(authorization: Optional[str] = Header(default=None)) -> AuthenticatedUser:
    """FastAPI dependency that validates the Bearer Firebase ID token.

    Args:
        authorization: HTTP Authorization header expected as 'Bearer <jwt>'.

    Returns:
        AuthenticatedUser containing the verified uid, email, and display name.

    Raises:
        HTTPException: 401 Unauthorized if the header or token is missing/invalid.
    """
    log_function_call(
        "verify_firebase_id_token",
        has_authorization=bool(authorization),
    )

    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid Authorization header. Please sign in with Google.",
        )

    id_token = authorization.split(" ", 1)[1].strip()
    if not id_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Empty authentication token. Please sign in with Google.",
        )

    try:
        ensure_firebase_app()
        decoded = firebase_auth.verify_id_token(id_token)
    except HTTPException:
        raise
    except Exception as exc:  # noqa: BLE001
        logger.error("Firebase ID token verification failed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired Google sign-in session. Please sign in again.",
        ) from exc

    uid = str(decoded.get("uid", "")).strip()
    if not uid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Verified token did not contain a valid user ID.",
        )

    user = AuthenticatedUser(
        uid=uid,
        email=decoded.get("email"),
        name=decoded.get("name"),
    )
    logger.info("Authenticated Firebase user uid=%s", user.uid)
    return user

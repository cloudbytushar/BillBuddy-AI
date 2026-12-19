"""
===============================================================================
BillBuddy AI — Centralized Backend Configuration Module
===============================================================================
Feature Overview:
    Centralizes all runtime configuration, Gemini model identifiers, file upload
    constraints, timezone rules, PDF text thresholds, and security settings for
    the BillBuddy AI FastAPI backend.

Use Cases:
    1. Model Management: Defines the primary Gemini model ('gemini-4-hydrogen')
       and fallback model ('gemini-3.8-flash') in one place so updates require
       editing only this file.
    2. Upload Validation: Sets the strict 4 MB per-file maximum and allowed
       image/PDF MIME types enforced on every multipart upload.
    3. Fact Calculation Rules: Configures the India Standard Time (Asia/Kolkata)
       timezone used for warranty expiry, return window, and days-left math.
    4. PDF Selectable Text Detection: Sets the minimum character threshold used
       to decide whether a warranty PDF has selectable text or requires Gemini
       transcription.
    5. Environment Integration: Reads GEMINI_API_KEY, FIREBASE_PROJECT_ID,
       PORT, and LOG_LEVEL from environment variables without hardcoding any
       secrets in source control.
===============================================================================
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Final

from dotenv import load_dotenv

# Load local .env files if present (never committed to git, never overriding runtime env)
_BACKEND_DIR = Path(__file__).resolve().parent
_ROOT_DIR = _BACKEND_DIR.parent
for _env_path in (_ROOT_DIR / ".env.local", _ROOT_DIR / ".env", _BACKEND_DIR / ".env"):
    if _env_path.exists():
        load_dotenv(dotenv_path=_env_path, override=False)

# -----------------------------------------------------------------------------
# Application Identity
# -----------------------------------------------------------------------------
APP_NAME: Final[str] = "BillBuddy AI: Scan to Claim"
APP_TEAM: Final[str] = "ClaimCraft"
APP_VERSION: Final[str] = "1.0.0"

# -----------------------------------------------------------------------------
# Gemini Model Configuration (Centralized)
# -----------------------------------------------------------------------------
PRIMARY_GEMINI_MODEL: Final[str] = os.getenv("GEMINI_PRIMARY_MODEL", "gemini-4-hydrogen")
FALLBACK_GEMINI_MODEL: Final[str] = os.getenv("GEMINI_FALLBACK_MODEL", "gemini-3.8-flash")
SAFETY_FALLBACK_GEMINI_MODEL: Final[str] = os.getenv(
    "GEMINI_SAFETY_FALLBACK_MODEL", "gemini-helium"
)
GEMINI_MODEL_CHAIN: Final[tuple[str, ...]] = tuple(
    dict.fromkeys((PRIMARY_GEMINI_MODEL, FALLBACK_GEMINI_MODEL, SAFETY_FALLBACK_GEMINI_MODEL))
)
GEMINI_USER_AGENT: Final[str] = "aistudio-build"

# -----------------------------------------------------------------------------
# File Upload Limits & Accepted Formats
# -----------------------------------------------------------------------------
MAX_IMAGE_SIZE_BYTES: Final[int] = 4 * 1024 * 1024  # 4 MB max for images
MAX_IMAGE_SIZE_MB: Final[int] = 4
MAX_PDF_SIZE_BYTES: Final[int] = 20 * 1024 * 1024  # 20 MB max for PDF bills & warranties
MAX_PDF_SIZE_MB: Final[int] = 20
MAX_FILE_SIZE_BYTES: Final[int] = MAX_PDF_SIZE_BYTES
MAX_FILE_SIZE_MB: Final[int] = MAX_PDF_SIZE_MB
MAX_INLINE_PDF_BYTES_FOR_GEMINI: Final[int] = 15 * 1024 * 1024
MAX_EXTRACTED_TEXT_CHARS: Final[int] = 80000

ALLOWED_IMAGE_MIME_TYPES: Final[frozenset[str]] = frozenset(
    {
        "image/jpeg",
        "image/jpg",
        "image/png",
        "image/webp",
        "image/heic",
        "image/heif",
    }
)
ALLOWED_PDF_MIME_TYPES: Final[frozenset[str]] = frozenset({"application/pdf"})
ALLOWED_UPLOAD_MIME_TYPES: Final[frozenset[str]] = (
    ALLOWED_IMAGE_MIME_TYPES | ALLOWED_PDF_MIME_TYPES
)

# Minimum non-whitespace character count to treat a PDF as having selectable text
MIN_SELECTABLE_PDF_TEXT_CHARS: Final[int] = 40

# -----------------------------------------------------------------------------
# Date & Timezone Configuration
# -----------------------------------------------------------------------------
INDIA_TIMEZONE: Final[str] = "Asia/Kolkata"

# -----------------------------------------------------------------------------
# Extraction Field Registry
# -----------------------------------------------------------------------------
CORE_EXTRACTION_FIELDS: Final[tuple[str, ...]] = (
    "productName",
    "brand",
    "modelNumber",
    "serialNumber",
    "serialFromPhoto",
    "sellerName",
    "invoiceNumber",
    "purchaseDate",
    "warrantyMonths",
    "returnDays",
)

# -----------------------------------------------------------------------------
# Server & Runtime Environment
# -----------------------------------------------------------------------------
PORT: Final[int] = int(os.getenv("PORT", "8080"))
LOG_LEVEL: Final[str] = os.getenv("LOG_LEVEL", "INFO").upper()
FIREBASE_PROJECT_ID: Final[str] = os.getenv("FIREBASE_PROJECT_ID", "").strip()
FRONTEND_DIST_DIR: Final[Path] = _ROOT_DIR / "frontend" / "dist"


def _resolve_raw_gemini_api_key() -> str:
    """Resolve raw server-side Gemini API key from supported environment variables."""
    for env_name in ("GEMINI_API_KEY", "GOOGLE_API_KEY", "API_KEY"):
        candidate = os.getenv(env_name, "").strip()
        if candidate and candidate != "MY_GEMINI_API_KEY":
            return candidate
    return ""


def is_gemini_api_key_configured() -> bool:
    """Return True if a non-placeholder server-side Gemini API key is configured."""
    return bool(_resolve_raw_gemini_api_key())


def get_gemini_api_key() -> str:
    """Return the configured GEMINI_API_KEY from the environment.

    Raises:
        RuntimeError: If GEMINI_API_KEY is missing or blank.
    """
    api_key = _resolve_raw_gemini_api_key()
    if not api_key:
        raise RuntimeError(
            "GEMINI_API_KEY_MISSING: GEMINI_API_KEY environment variable is not configured on the server."
        )
    return api_key

"""
===============================================================================
BillBuddy AI — FastAPI Application Entrypoint & Static SPA Server
===============================================================================
Feature Overview:
    Main FastAPI server for BillBuddy AI: Scan to Claim (Team ClaimCraft).
    Exposes Step 1 REST endpoints (`/api/health` and `POST /api/extract`),
    enforces Firebase ID token verification on protected routes, catches and
    logs all server errors cleanly, and serves the built React + Vite frontend
    from `/frontend/dist` with SPA fallback routing for direct links like
    `/p/:passportId`.

Use Cases:
    1. Deployment Health Check (`GET /api/health`): Public unauthenticated
       health endpoint returning service status and active configured model
       names for Cloud Run readiness probes.
    2. Bill & Warranty Extraction (`POST /api/extract`): Authenticated
       multipart endpoint accepting `bill` (required), `warranty` (optional),
       and `serialPhoto` (optional), validating file types and 4 MB limits,
       extracting selectable PDF text or transcribing with Gemini, extracting
       structured JSON fields, validating dates/serials/clauses, and returning
       deterministic IST warranty dates.
    3. Single-Container Cloud Run Serving: Serves Vite static assets and routes
       all non-`/api/*` paths to `index.html` so deep-linking and browser
       refreshing work reliably.
===============================================================================
"""

from __future__ import annotations

from pathlib import Path
from typing import Optional

from fastapi import Depends, FastAPI, File, HTTPException, Request, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .auth import AuthenticatedUser, verify_firebase_id_token
from .config import (
    APP_NAME,
    APP_TEAM,
    APP_VERSION,
    FALLBACK_GEMINI_MODEL,
    FRONTEND_DIST_DIR,
    INDIA_TIMEZONE,
    MAX_IMAGE_SIZE_MB,
    MAX_PDF_SIZE_MB,
    PRIMARY_GEMINI_MODEL,
    is_gemini_api_key_configured,
)
from .extraction import (
    ExtractionResponse,
    WarrantyTextSource,
    build_validated_extraction_response,
    extract_selectable_pdf_text,
    validate_upload_file,
)
from .gemini_client import extract_document_fields, transcribe_warranty_document
from .logger import log_function_call, logger

app = FastAPI(
    title=APP_NAME,
    version=APP_VERSION,
    description="Digital Warranty Passport backend powered by FastAPI and Gemini.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Catch and log any unexpected unhandled exception and return a clean JSON error."""
    logger.exception("Unhandled error on %s %s: %s", request.method, request.url.path, exc)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={
            "detail": "An unexpected server error occurred. Please try again.",
        },
    )


@app.get("/api/health")
async def health_check() -> dict[str, object]:
    """Public unauthenticated health check endpoint for Cloud Run and verification.

    Returns:
        JSON status payload including service metadata, file limits, and configured models.
    """
    log_function_call("health_check")
    return {
        "status": "ok",
        "service": APP_NAME,
        "team": APP_TEAM,
        "version": APP_VERSION,
        "timezone": INDIA_TIMEZONE,
        "geminiConfigured": is_gemini_api_key_configured(),
        "limits": {
            "maxImageMb": MAX_IMAGE_SIZE_MB,
            "maxPdfMb": MAX_PDF_SIZE_MB,
        },
        "models": {
            "primary": PRIMARY_GEMINI_MODEL,
            "fallback": FALLBACK_GEMINI_MODEL,
        },
    }


@app.post("/api/extract", response_model=ExtractionResponse)
async def extract_documents(
    bill: UploadFile = File(..., description="Required purchase bill / invoice (image up to 4 MB or PDF up to 20 MB)"),
    warranty: Optional[UploadFile] = File(default=None, description="Optional warranty document (image up to 4 MB or PDF up to 20 MB)"),
    serialPhoto: Optional[UploadFile] = File(default=None, description="Optional serial number sticker photo (image up to 4 MB)"),
    user: AuthenticatedUser = Depends(verify_firebase_id_token),
) -> ExtractionResponse:
    """Validate uploaded documents, extract selectable PDF text, call Gemini for
    structured extraction, validate all facts, and calculate IST warranty dates.

    Args:
        bill: Required purchase invoice file.
        warranty: Optional warranty policy file (PDF or image).
        serialPhoto: Optional serial number photo (image).
        user: Authenticated Firebase user verified via Bearer ID token.

    Returns:
        Validated ExtractionResponse with extracted fields, clauses, flags, and dates.

    Raises:
        HTTPException: 400/413 for invalid uploads, 401 for auth failures, 429/502 on AI errors.
    """
    log_function_call(
        "extract_documents",
        uid=user.uid,
        bill_filename=bill.filename,
        has_warranty=warranty is not None,
        has_serial_photo=serialPhoto is not None,
    )

    validated_bill = await validate_upload_file(bill, field_name="bill", allow_pdf=True)
    validated_warranty = (
        await validate_upload_file(warranty, field_name="warranty", allow_pdf=True)
        if warranty is not None
        else None
    )
    validated_serial = (
        await validate_upload_file(serialPhoto, field_name="serialPhoto", allow_pdf=False)
        if serialPhoto is not None
        else None
    )

    bill_text: Optional[str] = None
    if validated_bill.mime_type == "application/pdf":
        bill_text = extract_selectable_pdf_text(validated_bill.content)

    warranty_text: Optional[str] = None
    warranty_text_source: WarrantyTextSource = "none"

    try:
        if validated_warranty is not None:
            if validated_warranty.mime_type == "application/pdf":
                pdf_text = extract_selectable_pdf_text(validated_warranty.content)
                if pdf_text:
                    warranty_text = pdf_text
                    warranty_text_source = "pdf_text"
                else:
                    transcribed, _ = transcribe_warranty_document(validated_warranty)
                    warranty_text = transcribed or None
                    warranty_text_source = "transcribed" if transcribed else "none"
            else:
                transcribed, _ = transcribe_warranty_document(validated_warranty)
                warranty_text = transcribed or None
                warranty_text_source = "transcribed" if transcribed else "none"

        raw_extraction, model_used = extract_document_fields(
            bill_upload=validated_bill,
            bill_text=bill_text,
            warranty_upload=validated_warranty,
            serial_upload=validated_serial,
            warranty_text=warranty_text,
            warranty_text_source=warranty_text_source,
        )
    except HTTPException:
        raise
    except Exception as exc:  # noqa: BLE001
        logger.error("Extraction pipeline error for uid=%s: %s", user.uid, exc)
        err_text = str(exc)
        if "GEMINI_API_KEY_MISSING" in err_text or "not configured on the server" in err_text:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="GEMINI_API_KEY is not set on the server yet. Configure GEMINI_API_KEY and try again.",
            ) from exc
        if "API_KEY_INVALID" in err_text or "PERMISSION_DENIED" in err_text:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Gemini API key was rejected (unauthorized/invalid key). Verify GEMINI_API_KEY and try again.",
            ) from exc
        if "RESOURCE_EXHAUSTED" in err_text or "429" in err_text:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Gemini API quota limit reached. Please wait a moment and click Retry.",
            ) from exc
        if "exceeds the" in err_text or "too large for inline OCR" in err_text:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=err_text,
            ) from exc
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Could not analyze the uploaded documents with Gemini ({err_text[:160]}). Please check clarity and try again.",
        ) from exc

    result = build_validated_extraction_response(
        raw=raw_extraction,
        warranty_text=warranty_text,
        warranty_text_source=warranty_text_source,
        has_serial_photo=validated_serial is not None,
        model_used=model_used,
    )
    logger.info(
        "Extraction succeeded for uid=%s (model=%s, uncertain=%d, clauses=%d, serialMismatch=%s)",
        user.uid,
        result.modelUsed,
        len(result.uncertainFields),
        len(result.clauses),
        result.serialMismatch,
    )
    return result


# -----------------------------------------------------------------------------
# Static Frontend Serving & SPA Fallback (Cloud Run Single-Container Support)
# -----------------------------------------------------------------------------
def _mount_frontend_spa(application: FastAPI, dist_dir: Path) -> None:
    """Mount built React + Vite static assets and configure SPA fallback routing.

    Any non-`/api` route serves `index.html` so deep links like `/p/:passportId`
    work on direct navigation and browser refresh.

    Args:
        application: FastAPI app instance.
        dist_dir: Path to compiled Vite distribution directory.
    """
    log_function_call("_mount_frontend_spa", dist_dir=str(dist_dir), exists=dist_dir.exists())
    if not dist_dir.exists():
        logger.info("Frontend dist directory not found at %s; running API-only mode.", dist_dir)
        return

    assets_dir = dist_dir / "assets"
    if assets_dir.exists():
        application.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    index_file = dist_dir / "index.html"

    @application.get("/{full_path:path}")
    async def spa_fallback(full_path: str) -> FileResponse:
        """Serve matching static files from dist or fall back to index.html."""
        if full_path.startswith("api/") or full_path == "api":
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="API endpoint not found.")

        candidate = (dist_dir / full_path).resolve()
        if (
            full_path
            and candidate.is_file()
            and str(candidate).startswith(str(dist_dir.resolve()))
        ):
            return FileResponse(candidate)

        if not index_file.exists():
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Frontend build missing.")
        return FileResponse(index_file)


_mount_frontend_spa(app, FRONTEND_DIST_DIR)

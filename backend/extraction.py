"""
===============================================================================
BillBuddy AI — Extraction Schema, Validation & PDF Text Extraction Module
===============================================================================
Feature Overview:
    Defines the Pydantic schemas for structured Gemini extraction, validates
    uploaded multipart files (type and 4 MB ceiling), extracts selectable text
    from PDF warranty documents using pypdf, sanitizes and validates every
    returned field and date, detects bill-vs-photo serial number mismatches,
    and verifies extracted warranty clause quotes against the source warranty
    text.

Use Cases:
    1. Upload Guard: Rejects unsupported file types or files exceeding 4 MB
       before any Gemini API call is made.
    2. Selectable PDF Text Extraction: Extracts raw text from digital PDF
       warranty policies via pypdf so Gemini does not need to transcribe them.
    3. Strict Null & Uncertainty Enforcement: Guarantees that any missing,
       blank, or invalidly formatted field becomes null and is automatically
       recorded in uncertainFields.
    4. Serial Cross-Checking: Compares normalized serialNumber (from bill) and
       serialFromPhoto (from label photo) and flags mismatches explicitly.
    5. Verbatim Quote Verification: Normalizes whitespace, newlines, and casing
       to keep only quotes that genuinely appear in warrantyText when warranty
       text is available.
===============================================================================
"""

from __future__ import annotations

import io
import re
from dataclasses import dataclass
from typing import Literal, Optional

from fastapi import HTTPException, UploadFile, status
from pydantic import BaseModel, Field
from pypdf import PdfReader

from .config import (
    ALLOWED_IMAGE_MIME_TYPES,
    ALLOWED_UPLOAD_MIME_TYPES,
    CORE_EXTRACTION_FIELDS,
    MAX_IMAGE_SIZE_BYTES,
    MAX_IMAGE_SIZE_MB,
    MAX_PDF_SIZE_BYTES,
    MAX_PDF_SIZE_MB,
    MIN_SELECTABLE_PDF_TEXT_CHARS,
)
from .dates import calculate_warranty_facts, parse_iso_date
from .logger import log_function_call, logger

ClauseType = Literal["covered", "excluded", "condition"]
WarrantyTextSource = Literal["pdf_text", "transcribed", "none"]


class WarrantyClause(BaseModel):
    """Single verbatim warranty clause extracted from warranty text or receipt."""

    type: ClauseType = Field(
        description="Classification of the clause: covered, excluded, or condition."
    )
    quote: str = Field(
        description="Exact verbatim quote copied from the document without paraphrasing."
    )
    section: Optional[str] = Field(
        default=None,
        description="Section number or heading label if visible, otherwise null.",
    )


class RawGeminiExtraction(BaseModel):
    """Structured JSON schema requested directly from Gemini."""

    productName: Optional[str] = Field(default=None)
    brand: Optional[str] = Field(default=None)
    modelNumber: Optional[str] = Field(default=None)
    serialNumber: Optional[str] = Field(default=None)
    serialFromPhoto: Optional[str] = Field(default=None)
    sellerName: Optional[str] = Field(default=None)
    invoiceNumber: Optional[str] = Field(default=None)
    purchaseDate: Optional[str] = Field(
        default=None,
        description="ISO YYYY-MM-DD purchase date only if explicitly stated, else null.",
    )
    warrantyMonths: Optional[int] = Field(
        default=None,
        description="Warranty duration in whole months if explicitly stated, else null.",
    )
    returnDays: Optional[int] = Field(
        default=None,
        description="Return/exchange window in whole days if explicitly stated, else null.",
    )
    clauses: list[WarrantyClause] = Field(default_factory=list)
    uncertainFields: list[str] = Field(default_factory=list)


class TranscriptionResult(BaseModel):
    """Structured JSON schema for verbatim warranty document transcription."""

    warrantyText: str = Field(
        default="",
        description="Full verbatim plain-text transcription of the warranty document.",
    )


class ExtractionResponse(BaseModel):
    """Validated API response returned by POST /api/extract."""

    productName: Optional[str]
    brand: Optional[str]
    modelNumber: Optional[str]
    serialNumber: Optional[str]
    serialFromPhoto: Optional[str]
    sellerName: Optional[str]
    invoiceNumber: Optional[str]
    purchaseDate: Optional[str]
    warrantyMonths: Optional[int]
    returnDays: Optional[int]
    clauses: list[WarrantyClause]
    uncertainFields: list[str]
    serialMismatch: bool
    warrantyText: Optional[str]
    warrantyTextSource: WarrantyTextSource
    warrantyExpiry: Optional[str]
    returnBy: Optional[str]
    daysLeft: Optional[int]
    warrantyStatus: Literal["active", "expired", "unknown"]
    todayIst: str
    modelUsed: str


@dataclass(frozen=True)
class ValidatedUpload:
    """In-memory validated upload metadata and raw bytes."""

    field_name: str
    filename: str
    mime_type: str
    size_bytes: int
    content: bytes


def _infer_mime_type(upload: UploadFile) -> str:
    """Normalize upload MIME type using content_type with filename extension fallback.

    Args:
        upload: FastAPI UploadFile instance.

    Returns:
        Lowercased MIME type string.
    """
    mime = (upload.content_type or "").split(";", 1)[0].strip().lower()
    if mime in ALLOWED_UPLOAD_MIME_TYPES:
        return "image/jpeg" if mime == "image/jpg" else mime

    filename = (upload.filename or "").lower()
    if filename.endswith(".pdf"):
        return "application/pdf"
    if filename.endswith((".jpg", ".jpeg")):
        return "image/jpeg"
    if filename.endswith(".png"):
        return "image/png"
    if filename.endswith(".webp"):
        return "image/webp"
    if filename.endswith(".heic"):
        return "image/heic"
    if filename.endswith(".heif"):
        return "image/heif"
    return mime


async def validate_upload_file(
    upload: UploadFile,
    field_name: str,
    allow_pdf: bool = True,
) -> ValidatedUpload:
    """Validate an uploaded file's MIME type and strict 4 MB size limit.

    Args:
        upload: Incoming multipart UploadFile.
        field_name: Logical slot name ('bill', 'warranty', or 'serialPhoto').
        allow_pdf: Whether application/pdf is permitted for this slot.

    Returns:
        ValidatedUpload containing sanitized metadata and file bytes.

    Raises:
        HTTPException: 400 or 413 if the file is empty, too large, or unsupported.
    """
    log_function_call(
        "validate_upload_file",
        field_name=field_name,
        filename=upload.filename,
        content_type=upload.content_type,
        allow_pdf=allow_pdf,
    )
    mime_type = _infer_mime_type(upload)
    allowed = ALLOWED_UPLOAD_MIME_TYPES if allow_pdf else ALLOWED_IMAGE_MIME_TYPES

    if mime_type not in allowed:
        expected_desc = "an image (JPEG, PNG, WebP) or PDF" if allow_pdf else "an image (JPEG, PNG, WebP)"
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type for {field_name}. Please upload {expected_desc}.",
        )

    is_pdf = mime_type == "application/pdf"
    max_bytes = MAX_PDF_SIZE_BYTES if is_pdf else MAX_IMAGE_SIZE_BYTES
    max_mb = MAX_PDF_SIZE_MB if is_pdf else MAX_IMAGE_SIZE_MB

    content = await upload.read(max_bytes + 1)
    size_bytes = len(content)

    if size_bytes == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"The uploaded {field_name} file is empty.",
        )

    if size_bytes > max_bytes:
        kind = "PDF" if is_pdf else "image"
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"The {field_name} {kind} exceeds the {max_mb} MB maximum size limit.",
        )

    return ValidatedUpload(
        field_name=field_name,
        filename=(upload.filename or f"{field_name}.bin")[:180],
        mime_type=mime_type,
        size_bytes=size_bytes,
        content=content,
    )


def extract_selectable_pdf_text(pdf_bytes: bytes) -> Optional[str]:
    """Attempt to extract selectable text from a PDF document using pypdf.

    Never logs the extracted file contents to uphold strict privacy rules.

    Args:
        pdf_bytes: Raw PDF binary content.

    Returns:
        Extracted plain text if character count meets MIN_SELECTABLE_PDF_TEXT_CHARS,
        otherwise None (signaling scanned/image PDF requiring Gemini transcription).
    """
    log_function_call("extract_selectable_pdf_text", byte_length=len(pdf_bytes))
    try:
        reader = PdfReader(io.BytesIO(pdf_bytes))
        pages_text: list[str] = []
        for page in reader.pages:
            page_text = page.extract_text() or ""
            if page_text.strip():
                pages_text.append(page_text.strip())
        combined = "\n\n".join(pages_text).strip()
        non_ws_len = len(re.sub(r"\s+", "", combined))
        logger.info(
            "PDF text inspection complete (pages=%d, non_whitespace_chars=%d)",
            len(reader.pages),
            non_ws_len,
        )
        if non_ws_len >= MIN_SELECTABLE_PDF_TEXT_CHARS:
            return combined
        return None
    except Exception as exc:  # noqa: BLE001
        logger.error("pypdf text extraction failed; falling back to transcription: %s", exc)
        return None


def _clean_optional_string(value: Optional[str]) -> Optional[str]:
    """Clean extracted string values, converting empty or placeholder values to None.

    Args:
        value: Raw string returned by Gemini.

    Returns:
        Trimmed non-empty string or None.
    """
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if cleaned.lower() in {"null", "none", "n/a", "na", "unknown", "not available", "not specified"}:
        return None
    return cleaned


def _clean_optional_non_negative_int(value: Optional[int | str]) -> Optional[int]:
    """Validate that a numeric field is a sensible non-negative integer.

    Args:
        value: Candidate integer or digit string value.

    Returns:
        Valid integer or None.
    """
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, str) and value.strip().isdigit():
        value = int(value.strip())
    if isinstance(value, int) and 0 <= value <= 1200:
        return value
    return None


def normalize_for_quote_match(text: str) -> str:
    """Normalize text by unifying smart quotes/dashes, lowercasing, and collapsing whitespace.

    Args:
        text: Input quote or document body text.

    Returns:
        Single-space normalized lowercase string.
    """
    unified = (
        text.replace("\u2018", "'")
        .replace("\u2019", "'")
        .replace("\u201c", '"')
        .replace("\u201d", '"')
        .replace("\u2013", "-")
        .replace("\u2014", "-")
    )
    return re.sub(r"\s+", " ", unified).strip().lower()


def normalize_serial(serial: Optional[str]) -> Optional[str]:
    """Normalize a serial number by removing whitespace/separators and uppercasing.

    Args:
        serial: Raw serial string.

    Returns:
        Canonical alphanumeric serial string or None.
    """
    cleaned = _clean_optional_string(serial)
    if not cleaned:
        return None
    normalized = re.sub(r"[^a-zA-Z0-9]", "", cleaned).upper()
    return normalized or None


def filter_grounded_clauses(
    clauses: list[WarrantyClause],
    warranty_text: Optional[str],
) -> list[WarrantyClause]:
    """Keep warranty clauses whose verbatim quote is grounded in warrantyText.

    When warranty_text is present, a quote is retained only if it appears inside
    warranty_text (ignoring case, line breaks, and extra spaces). When no
    separate warranty_text exists (e.g., bill-only upload), non-empty extracted
    clauses are cleaned and returned.

    Args:
        clauses: Candidate clauses produced by Gemini.
        warranty_text: Source warranty text from PDF extraction or transcription.

    Returns:
        List of validated, deduplicated WarrantyClause objects.
    """
    log_function_call(
        "filter_grounded_clauses",
        candidate_count=len(clauses),
        has_warranty_text=bool(warranty_text),
    )
    normalized_source = normalize_for_quote_match(warranty_text) if warranty_text else ""
    verified: list[WarrantyClause] = []
    seen_quotes: set[str] = set()

    for clause in clauses:
        quote_clean = clause.quote.strip()
        if not quote_clean:
            continue
        norm_quote = normalize_for_quote_match(quote_clean)
        if not norm_quote or norm_quote in seen_quotes:
            continue
        if normalized_source and norm_quote not in normalized_source:
            logger.info("Dropped ungrounded clause quote not found in warrantyText")
            continue
        seen_quotes.add(norm_quote)
        verified.append(
            WarrantyClause(
                type=clause.type,
                quote=quote_clean,
                section=_clean_optional_string(clause.section),
            )
        )
    return verified


def build_validated_extraction_response(
    *,
    raw: RawGeminiExtraction,
    warranty_text: Optional[str],
    warranty_text_source: WarrantyTextSource,
    has_serial_photo: bool,
    model_used: str,
) -> ExtractionResponse:
    """Validate all Gemini extraction fields, compute IST dates, flag mismatches,
    and guarantee missing fields are null and included in uncertainFields.

    Args:
        raw: Structured RawGeminiExtraction returned by Gemini.
        warranty_text: Extracted or transcribed warranty text, or None.
        warranty_text_source: 'pdf_text', 'transcribed', or 'none'.
        has_serial_photo: Whether the user uploaded a separate serial photo.
        model_used: Exact Gemini model identifier that succeeded.

    Returns:
        Fully validated ExtractionResponse ready for the frontend.
    """
    log_function_call(
        "build_validated_extraction_response",
        warranty_text_source=warranty_text_source,
        has_serial_photo=has_serial_photo,
        model_used=model_used,
    )

    product_name = _clean_optional_string(raw.productName)
    brand = _clean_optional_string(raw.brand)
    model_number = _clean_optional_string(raw.modelNumber)
    serial_number = _clean_optional_string(raw.serialNumber)
    serial_from_photo = _clean_optional_string(raw.serialFromPhoto) if has_serial_photo else None
    seller_name = _clean_optional_string(raw.sellerName)
    invoice_number = _clean_optional_string(raw.invoiceNumber)

    raw_date = _clean_optional_string(raw.purchaseDate)
    iso_date_prefix = raw_date.split("T", 1)[0].strip() if raw_date else None
    parsed_purchase_date = parse_iso_date(iso_date_prefix)
    purchase_date = parsed_purchase_date.isoformat() if parsed_purchase_date else None

    warranty_months = _clean_optional_non_negative_int(raw.warrantyMonths)
    return_days = _clean_optional_non_negative_int(raw.returnDays)

    validated_map = {
        "productName": product_name,
        "brand": brand,
        "modelNumber": model_number,
        "serialNumber": serial_number,
        "serialFromPhoto": serial_from_photo,
        "sellerName": seller_name,
        "invoiceNumber": invoice_number,
        "purchaseDate": purchase_date,
        "warrantyMonths": warranty_months,
        "returnDays": return_days,
    }

    # Build deduplicated uncertainFields preserving valid model flags + all missing fields
    uncertain_set: list[str] = []
    allowed_field_names = set(CORE_EXTRACTION_FIELDS)

    for candidate in raw.uncertainFields:
        if candidate in allowed_field_names and candidate not in uncertain_set:
            if candidate == "serialFromPhoto" and not has_serial_photo:
                continue
            uncertain_set.append(candidate)

    for field_name in CORE_EXTRACTION_FIELDS:
        if field_name == "serialFromPhoto" and not has_serial_photo:
            continue
        if validated_map[field_name] is None and field_name not in uncertain_set:
            uncertain_set.append(field_name)

    # Check bill serial vs photo serial mismatch
    norm_bill_serial = normalize_serial(serial_number)
    norm_photo_serial = normalize_serial(serial_from_photo)
    serial_mismatch = bool(
        norm_bill_serial and norm_photo_serial and norm_bill_serial != norm_photo_serial
    )

    # Verify quotes against warrantyText when warranty text is present
    verified_clauses = filter_grounded_clauses(raw.clauses, warranty_text)

    # Deterministic IST date calculations (code, never AI)
    timeline = calculate_warranty_facts(
        purchase_date_str=purchase_date,
        warranty_months=warranty_months,
        return_days=return_days,
    )

    return ExtractionResponse(
        productName=product_name,
        brand=brand,
        modelNumber=model_number,
        serialNumber=serial_number,
        serialFromPhoto=serial_from_photo,
        sellerName=seller_name,
        invoiceNumber=invoice_number,
        purchaseDate=purchase_date,
        warrantyMonths=warranty_months,
        returnDays=return_days,
        clauses=verified_clauses,
        uncertainFields=uncertain_set,
        serialMismatch=serial_mismatch,
        warrantyText=warranty_text,
        warrantyTextSource=warranty_text_source,
        warrantyExpiry=timeline.warranty_expiry,
        returnBy=timeline.return_by,
        daysLeft=timeline.days_left,
        warrantyStatus=timeline.warranty_status,  # type: ignore[arg-type]
        todayIst=timeline.today_ist,
        modelUsed=model_used,
    )

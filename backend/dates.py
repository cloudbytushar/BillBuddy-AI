"""
===============================================================================
BillBuddy AI — Deterministic Warranty Date & India Time Calculation Module
===============================================================================
Feature Overview:
    Computes all deterministic warranty timeline facts strictly in server code
    (never delegated to AI) using India Standard Time (Asia/Kolkata) and exact
    calendar month-end arithmetic via python-dateutil relativedelta.

Use Cases:
    1. Purchase Date Validation: Parses and validates YYYY-MM-DD dates so
       impossible dates (e.g., 2026-02-31) are rejected cleanly.
    2. Warranty Expiry Calculation: Adds warrantyMonths to purchaseDate using
       relativedelta so month-end dates clamp accurately (e.g., 2026-01-31 +
       1 month = 2026-02-28; 2028-01-31 + 1 month = 2028-02-29).
    3. Return Window Calculation: Adds returnDays to purchaseDate to produce
       the deterministic returnBy date.
    4. Days Left & Active Status: Compares warrantyExpiry against today's date
       in Asia/Kolkata (IST) to report exact days remaining and whether the
       warranty is active, expired, or unknown.
===============================================================================
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Optional
from zoneinfo import ZoneInfo

from dateutil.relativedelta import relativedelta

from .config import INDIA_TIMEZONE
from .logger import log_function_call, logger

ISO_DATE_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}$")


@dataclass(frozen=True)
class WarrantyTimelineFacts:
    """Deterministic date calculations derived from validated purchase facts."""

    warranty_expiry: Optional[str]
    return_by: Optional[str]
    days_left: Optional[int]
    warranty_status: str  # "active" | "expired" | "unknown"
    today_ist: str


def get_today_ist() -> date:
    """Return the current calendar date in India Standard Time (Asia/Kolkata).

    Returns:
        Current date object in Asia/Kolkata timezone.
    """
    log_function_call("get_today_ist", timezone=INDIA_TIMEZONE)
    return datetime.now(ZoneInfo(INDIA_TIMEZONE)).date()


def parse_iso_date(date_str: Optional[str]) -> Optional[date]:
    """Validate and parse a strict YYYY-MM-DD date string.

    Args:
        date_str: Candidate ISO calendar date string or None.

    Returns:
        Parsed date object if valid, otherwise None.
    """
    log_function_call("parse_iso_date", date_str=date_str)
    if not date_str or not isinstance(date_str, str):
        return None
    cleaned = date_str.strip()
    if not ISO_DATE_PATTERN.match(cleaned):
        return None
    try:
        return date.fromisoformat(cleaned)
    except ValueError:
        logger.info("Rejected invalid calendar date string: %s", cleaned)
        return None


def calculate_warranty_facts(
    purchase_date_str: Optional[str],
    warranty_months: Optional[int],
    return_days: Optional[int],
    reference_today: Optional[date] = None,
) -> WarrantyTimelineFacts:
    """Compute warrantyExpiry, returnBy, daysLeft, and status in India time.

    Month-end edge cases are handled via dateutil.relativedelta so that
    adding 1 month to January 31 yields February 28 (or February 29 in leap
    years).

    Args:
        purchase_date_str: Validated YYYY-MM-DD purchase date or None.
        warranty_months: Non-negative integer duration in months or None.
        return_days: Non-negative integer return window in days or None.
        reference_today: Optional override date for deterministic testing.

    Returns:
        WarrantyTimelineFacts with ISO strings, integer days_left, and status.
    """
    log_function_call(
        "calculate_warranty_facts",
        purchase_date_str=purchase_date_str,
        warranty_months=warranty_months,
        return_days=return_days,
    )
    today = reference_today or get_today_ist()
    purchase_date = parse_iso_date(purchase_date_str)

    if purchase_date is None:
        return WarrantyTimelineFacts(
            warranty_expiry=None,
            return_by=None,
            days_left=None,
            warranty_status="unknown",
            today_ist=today.isoformat(),
        )

    warranty_expiry_date: Optional[date] = None
    days_left: Optional[int] = None
    warranty_status = "unknown"

    if isinstance(warranty_months, int) and warranty_months >= 0:
        warranty_expiry_date = purchase_date + relativedelta(months=warranty_months)
        days_left = (warranty_expiry_date - today).days
        warranty_status = "active" if days_left >= 0 else "expired"

    return_by_date: Optional[date] = None
    if isinstance(return_days, int) and return_days >= 0:
        return_by_date = purchase_date + timedelta(days=return_days)

    return WarrantyTimelineFacts(
        warranty_expiry=warranty_expiry_date.isoformat() if warranty_expiry_date else None,
        return_by=return_by_date.isoformat() if return_by_date else None,
        days_left=days_left,
        warranty_status=warranty_status,
        today_ist=today.isoformat(),
    )

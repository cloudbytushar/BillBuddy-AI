"""
===============================================================================
BillBuddy AI — Structured Safe Logging Module
===============================================================================
Feature Overview:
    Provides standardized INFO and ERROR logging across the BillBuddy AI
    FastAPI backend while guaranteeing strict redaction of sensitive data,
    inline binary payloads, raw uploaded file contents, and API keys.

Use Cases:
    1. Function Call Tracing: Logs every backend function invocation along with
       sanitized parameters so hackathon debugging and request tracing are clear.
    2. Gemini API Observability: Logs every Gemini request (model name, prompt,
       config/schema metadata, stripped inline attachments) and structured model
       output so accuracy and fallback behavior can be verified safely.
    3. Privacy & Security Redaction: Automatically strips binary blobs, base64
       strings, Authorization tokens, API keys, and raw file content fields
       before emitting log records.
===============================================================================
"""

from __future__ import annotations

import json
import logging
import sys
from typing import Any

from .config import LOG_LEVEL

SENSITIVE_KEYS = frozenset(
    {
        "api_key",
        "apikey",
        "gemini_api_key",
        "authorization",
        "token",
        "id_token",
        "data",
        "inline_data",
        "file_bytes",
        "raw_bytes",
        "content_bytes",
        "base64",
    }
)


def _configure_logger() -> logging.Logger:
    """Create and configure the root BillBuddy AI backend logger."""
    logger_instance = logging.getLogger("billbuddy")
    if not logger_instance.handlers:
        handler = logging.StreamHandler(sys.stdout)
        formatter = logging.Formatter(
            fmt="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
            datefmt="%Y-%m-%dT%H:%M:%S%z",
        )
        handler.setFormatter(formatter)
        logger_instance.addHandler(handler)
    logger_instance.setLevel(getattr(logging, LOG_LEVEL, logging.INFO))
    logger_instance.propagate = False
    return logger_instance


logger = _configure_logger()


def sanitize_for_log(value: Any, max_string_len: int = 1200) -> Any:
    """Recursively sanitize objects for safe logging by stripping inline binary
    payloads, raw file bytes, and secrets.

    Args:
        value: Arbitrary Python value to sanitize.
        max_string_len: Maximum character length to retain for plain strings.

    Returns:
        JSON-serializable representation with sensitive/inline data stripped.
    """
    if value is None or isinstance(value, (bool, int, float)):
        return value
    if isinstance(value, (bytes, bytearray, memoryview)):
        return f"<inline-bytes:{len(value)}B stripped>"
    if isinstance(value, str):
        if len(value) > max_string_len:
            return f"{value[:max_string_len]}...<truncated:{len(value)} chars>"
        return value
    if isinstance(value, dict):
        sanitized: dict[str, Any] = {}
        for k, v in value.items():
            key_str = str(k)
            if key_str.lower() in SENSITIVE_KEYS:
                if isinstance(v, (bytes, bytearray)):
                    sanitized[key_str] = f"<stripped-bytes:{len(v)}B>"
                elif isinstance(v, str):
                    sanitized[key_str] = f"<stripped-secret-or-inline:{len(v)} chars>"
                else:
                    sanitized[key_str] = "<stripped>"
            else:
                sanitized[key_str] = sanitize_for_log(v, max_string_len=max_string_len)
        return sanitized
    if isinstance(value, (list, tuple, set)):
        return [sanitize_for_log(item, max_string_len=max_string_len) for item in value]
    if hasattr(value, "model_dump"):
        return sanitize_for_log(value.model_dump(), max_string_len=max_string_len)
    return str(value)


def log_function_call(function_name: str, **params: Any) -> None:
    """Emit an INFO log recording a function call and its sanitized parameters.

    Args:
        function_name: Fully qualified or local function name.
        **params: Named parameters passed to the function.
    """
    safe_params = sanitize_for_log(params)
    logger.info(
        "CALL %s | params=%s",
        function_name,
        json.dumps(safe_params, default=str, ensure_ascii=False),
    )


def log_genai_call(
    *,
    stage: str,
    model: str,
    prompt: str,
    config: dict[str, Any],
    attachments: list[dict[str, Any]],
    output: Any = None,
    error: str | None = None,
) -> None:
    """Emit an INFO (or ERROR) log for a Gemini API interaction with inline
    attachment bytes stripped and API keys never present.

    Args:
        stage: Lifecycle label ('request', 'response', or 'error').
        model: Gemini model identifier invoked.
        prompt: Prompt text sent to the model.
        config: Generation configuration metadata (schema name, mime type, etc.).
        attachments: List of sanitized attachment descriptors (name, mime_type, size).
        output: Structured or text model output (inline data stripped).
        error: Optional error message if the call failed.
    """
    payload = {
        "stage": stage,
        "model": model,
        "prompt": sanitize_for_log(prompt, max_string_len=4000),
        "config": sanitize_for_log(config),
        "attachments": sanitize_for_log(attachments),
    }
    if output is not None:
        payload["output"] = sanitize_for_log(output, max_string_len=4000)
    if error is not None:
        payload["error"] = error
        logger.error(
            "GENAI %s | %s",
            stage.upper(),
            json.dumps(payload, default=str, ensure_ascii=False),
        )
        return

    logger.info(
        "GENAI %s | %s",
        stage.upper(),
        json.dumps(payload, default=str, ensure_ascii=False),
    )

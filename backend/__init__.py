"""
===============================================================================
BillBuddy AI — Backend Package Initializer
===============================================================================
Feature Overview:
    Marks the /backend directory as a Python package so FastAPI can be invoked
    consistently via `uvicorn backend.main:app` in Cloud Run containers and
    local development environments.

Use Cases:
    1. Container Startup: Allows Dockerfile CMD to run `uvicorn backend.main:app`.
    2. Local Testing: Enables relative imports across auth, config, dates,
       extraction, gemini_client, and logger modules.
===============================================================================
"""

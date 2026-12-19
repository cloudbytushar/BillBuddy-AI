# BillBuddy AI: Scan to Claim (Team ClaimCraft)

**Tagline:** A Digital Warranty Passport for every product you register.

BillBuddy AI turns paper receipts, warranty PDFs, and serial stickers into a structured Digital Warranty Passport. Step 1 implements the mobile-first Home screen, Google Sign-In, Upload screen with browser image compression & mobile camera capture, Python FastAPI extraction backend (`POST /api/extract` + `GET /api/health`), and Review screen displaying validated facts, uncertain/missing highlights, serial mismatch alerts, India-time warranty calculations, and grounded warranty clauses.

---

## Project Structure

```text
billbuddy-ai/
├── frontend/
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js
│   ├── .env.example
│   └── src/
│       ├── main.jsx
│       ├── App.jsx             # Client-side routes & auth state
│       ├── config.js           # Centralized frontend constants & limits
│       ├── logger.js           # Safe INFO/ERROR logger (strips inline data)
│       ├── firebase.js         # Firebase Auth (Google) + Firestore setup
│       ├── api.js              # Authenticated /api client (Bearer ID token)
│       ├── imageCompress.js    # Browser Canvas image compression (<4 MB / <600 KB target)
│       ├── styles.css          # Mobile-first design tokens & typography
│       └── pages/
│           ├── Home.jsx        # Product tagline, 4 steps, Google Sign-In
│           ├── Upload.jsx      # Bill (required), Warranty (optional), Serial photo (optional)
│           └── Review.jsx      # Full extraction result, flags, Unknowns, clauses
├── backend/
│   ├── main.py                 # FastAPI app, /api/health, /api/extract, SPA fallback
│   ├── auth.py                 # Firebase ID token verification (firebase-admin auth only)
│   ├── gemini_client.py        # google-genai structured JSON + model fallback
│   ├── extraction.py           # Pydantic schemas, file checks, pypdf text, quote verification
│   ├── dates.py                # Deterministic IST expiry, returnBy, daysLeft (relativedelta)
│   ├── config.py               # Centralized model names & limits
│   ├── logger.py               # Safe INFO/ERROR logging (never logs bytes or API key)
│   ├── requirements.txt
│   └── .env.example
├── Dockerfile                  # Multi-stage: builds /frontend, serves via FastAPI
├── .dockerignore
├── .gitignore
├── Design.md                   # Complete feature & architecture documentation
└── README.md
```

---

## Local Development (FastAPI + Vite)

### 1. Configure Environment Files

Copy the example environment templates (never commit `.env` files):

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Fill in:
- `backend/.env`: `GEMINI_API_KEY` and `FIREBASE_PROJECT_ID`
- `frontend/.env`: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_FIRESTORE_DATABASE_ID`

### 2. Run the FastAPI Backend

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
uvicorn backend.main:app --reload --host 0.0.0.0 --port 8000
```

Verify health check:

```bash
curl http://127.0.0.1:8000/api/health
```

### 3. Run the React + Vite Frontend

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api/*` directly to FastAPI on port `8000`.

---

## Single-Container Docker Build & Cloud Run Deploy

### Build & Run Locally with Docker

```bash
docker build \
  --build-arg VITE_FIREBASE_API_KEY="$VITE_FIREBASE_API_KEY" \
  --build-arg VITE_FIREBASE_AUTH_DOMAIN="$VITE_FIREBASE_AUTH_DOMAIN" \
  --build-arg VITE_FIREBASE_PROJECT_ID="$VITE_FIREBASE_PROJECT_ID" \
  --build-arg VITE_FIREBASE_APP_ID="$VITE_FIREBASE_APP_ID" \
  --build-arg VITE_FIREBASE_FIRESTORE_DATABASE_ID="(default)" \
  -t billbuddy-ai .

docker run --rm -p 8080:8080 \
  -e GEMINI_API_KEY="$GEMINI_API_KEY" \
  -e FIREBASE_PROJECT_ID="$FIREBASE_PROJECT_ID" \
  billbuddy-ai
```

### Deploy to Google Cloud Run

```bash
gcloud run deploy billbuddy-ai \
  --source . \
  --region asia-south1 \
  --allow-unauthenticated \
  --set-env-vars "FIREBASE_PROJECT_ID=YOUR_FIREBASE_PROJECT_ID" \
  --set-secrets "GEMINI_API_KEY=GEMINI_API_KEY:latest"
```

Verify the deployed container:

```bash
curl https://<YOUR-CLOUD-RUN-URL>/api/health
```

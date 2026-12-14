# Voice Intelligence AI

Turn meeting recordings into searchable, evidence-backed insights.
Record or upload a meeting, get a transcript with speakers, an AI-generated meeting report
(summary, decisions, action items, risks, open questions), and ask questions
about the meeting in a chat. Every answer cites the transcript segments it came from.

[![Backend image](https://github.com/ravikiran-cloudai/voice-intelligence-ai/actions/workflows/backend-image.yml/badge.svg)](https://github.com/ravikiran-cloudai/voice-intelligence-ai/actions/workflows/backend-image.yml)

| | |
|---|---|
| **Live app** | <https://voice.ravikiran.dpdns.org> |
| **API** | <https://voice-intelligence-api.onrender.com> ([docs](https://voice-intelligence-api.onrender.com/docs)) |
| **Architecture** | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · interactive: [architecture](https://voice.ravikiran.dpdns.org/architecture.html) · [step-by-step flow](https://voice.ravikiran.dpdns.org/pipeline-flow.html) |

> The live demo runs on free plans: the first request after a quiet period can take about a minute while the API wakes up.
> Please use only test audio you are allowed to share.

![Voice Intelligence AI dashboard](docs/images/dashboard.png)

*The dashboard: recording library (left), the meeting with its processing pipeline,
waveform player and AI meeting report (centre), and the AI assistant answering
with evidence citations (right).*

---

## Tech stack

| Category | Tools | Used for |
|---|---|---|
| **Frontend** | ![Next.js](https://img.shields.io/badge/Next.js-000000?style=flat&logo=nextdotjs&logoColor=white) ![React](https://img.shields.io/badge/React-20232A?style=flat&logo=react&logoColor=white) ![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat&logo=typescript&logoColor=white) | Meeting workspace UI; API client in `frontend/src/lib/api.ts`; hosted on Vercel |
| **Backend** | ![Python](https://img.shields.io/badge/Python-3776AB?style=flat&logo=python&logoColor=white) ![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=flat&logo=fastapi&logoColor=white) ![Pydantic](https://img.shields.io/badge/Pydantic-E92063?style=flat&logo=pydantic&logoColor=white) ![FFmpeg](https://img.shields.io/badge/FFmpeg-007808?style=flat&logo=ffmpeg&logoColor=white) | REST API, typed settings and schemas, audio conversion to 16 kHz WAV |
| **AI** | ![Azure AI Speech](https://img.shields.io/badge/Azure%20AI%20Speech-0078D4?style=flat) ![Gemini](https://img.shields.io/badge/Gemini-8E75B2?style=flat&logo=googlegemini&logoColor=white) ![LangChain](https://img.shields.io/badge/LangChain-1C3C3C?style=flat&logo=langchain&logoColor=white) | Speech to text with speakers; reports and answers with structured output |
| **Data** | ![MongoDB Atlas](https://img.shields.io/badge/MongoDB%20Atlas-47A248?style=flat&logo=mongodb&logoColor=white) ![Pinecone](https://img.shields.io/badge/Pinecone-1B1B1B?style=flat) | Recordings, transcripts, versioned reports; vector search for RAG |
| **Safety** | ![Guardrails module](https://img.shields.io/badge/Guardrails%20module-C92A2A?style=flat) ![slowapi](https://img.shields.io/badge/slowapi-495057?style=flat) | Rate limits, injection and PII defences, output checks |
| **Observability** | ![Langfuse](https://img.shields.io/badge/Langfuse-E8590C?style=flat) ![LangSmith](https://img.shields.io/badge/LangSmith-1C3C3C?style=flat&logo=langchain&logoColor=white) | LLM traces, cost and latency |
| **Quality** | ![pytest](https://img.shields.io/badge/pytest-0A9EDC?style=flat&logo=pytest&logoColor=white) ![Colab](https://img.shields.io/badge/Colab-F9AB00?style=flat&logo=googlecolab&logoColor=black) ![Hugging Face](https://img.shields.io/badge/Hugging%20Face-FFD21E?style=flat&logo=huggingface&logoColor=black) | Tests, evals, fine-tuning experiment |
| **Packaging** | ![Docker](https://img.shields.io/badge/Docker-2496ED?style=flat&logo=docker&logoColor=white) ![Docker Hub](https://img.shields.io/badge/Docker%20Hub-2496ED?style=flat&logo=docker&logoColor=white) | One image per release, no secrets inside |
| **CI/CD** | ![GitHub](https://img.shields.io/badge/GitHub-181717?style=flat&logo=github&logoColor=white) ![GitHub Actions](https://img.shields.io/badge/GitHub%20Actions-2088FF?style=flat&logo=githubactions&logoColor=white) | Tests on push, release button, tags and Releases |
| **Security scans** | ![Trivy](https://img.shields.io/badge/Trivy-1904DA?style=flat&logo=trivy&logoColor=white) ![Grype](https://img.shields.io/badge/Grype-0A3D62?style=flat) | Block fixable HIGH/CRITICAL CVEs and secrets before publishing |
| **Hosting** | ![Render](https://img.shields.io/badge/Render-000000?style=flat&logo=render&logoColor=white) ![Vercel](https://img.shields.io/badge/Vercel-000000?style=flat&logo=vercel&logoColor=white) | Backend container; frontend site |
| **Domain** | ![DigitalPlat DNS](https://img.shields.io/badge/DigitalPlat%20DNS-1971C2?style=flat) ![Let's Encrypt](https://img.shields.io/badge/Let%27s%20Encrypt-003A70?style=flat&logo=letsencrypt&logoColor=white) | voice.ravikiran.dpdns.org with automatic HTTPS |

## Features

- **Capture:** record from the microphone in the browser or drag and drop an audio file (MP3, M4A, WAV, AAC, OGG, FLAC, WebM and more). Uploads are converted to 16 kHz mono WAV with FFmpeg.
- **Transcribe:** speech to text with **Azure AI Speech**, split into time-stamped segments with speaker IDs.
- **Analyze:** **Gemini** via **LangChain** produces a structured meeting report: summary, decisions, action items (owner and deadline), risks and open questions. Every item links back to the transcript segments that support it. Prompt version and model are settings, so they change without code changes.
- **Ask (RAG):** the transcript is chunked, embedded and indexed in **Pinecone**. Questions are answered only from retrieved evidence, with citations and clickable timestamps that play the audio from that moment.
- **Guardrails:** rate limits, prompt-injection checks for questions and for text inside transcripts, PII redaction before any LLM call, and output checks on answers, covered by 78 tests.
- **Observability:** every LLM call is traced in **Langfuse** and **LangSmith**, tagged by feature.
- **Quality:** evals on a fixed recording to compare prompts and models, and a fine-tuning-by-distillation experiment.
- **Delivery:** Docker image per release, GitHub Actions with **Trivy** and **Grype** security gates, automatic deploy to **Render**; the frontend deploys on **Vercel**.
- **Persist:** recordings, transcripts and versioned reports are stored in **MongoDB Atlas**.

## How it works

```mermaid
flowchart LR
  B["Browser<br/>voice.ravikiran.dpdns.org"] --> N["Next.js<br/>(Vercel)"]
  N -- "API calls (CORS)" --> API["FastAPI + guardrails<br/>(Docker on Render)"]
  API --> FF["FFmpeg<br/>16 kHz WAV"]
  API --> AZ["Azure AI Speech<br/>transcript + speakers"]
  API --> GM["Gemini + LangChain<br/>report + answers"]
  API --> PC[("Pinecone<br/>chunks for RAG")]
  API --> MG[("MongoDB Atlas<br/>recordings, transcripts, reports")]
  GM -.-> TR["Langfuse / LangSmith"]
```

1. **Upload** → file checked and converted → saved.
2. **Transcribe** with Azure Speech → segments with speakers.
3. **Analyze**: transcript cleaned (PII, hidden instructions) → Gemini report with evidence → saved with its prompt version.
4. **Index**: chunks embedded into Pinecone.
5. **Ask**: rate limit → question checks → retrieve top chunks → Gemini answers from evidence only → output checks → answer with citations.

The full step-by-step diagrams, including CI/CD, are in **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

## API overview

All routes are listed with interactive docs at `/docs`.

| Method | Route | Purpose |
|---|---|---|
| `POST` | `/persisted/upload` | Upload an audio recording (converted to 16 kHz mono WAV) |
| `GET` | `/persisted` | List recordings |
| `GET` | `/persisted/{id}` | Get one recording |
| `POST` | `/persisted/{id}/transcribe` | Transcribe with Azure Speech |
| `GET` | `/persisted/{id}/transcript` | Get the saved transcript |
| `POST` | `/persisted/{id}/analyze` | Generate the meeting report (rate limited) |
| `GET` | `/persisted/{id}/report` | Get the latest report |
| `POST` | `/persisted/{id}/index` | Chunk and index the transcript in Pinecone |
| `POST` | `/persisted/{id}/retrieve` | Retrieve the most relevant chunks |
| `POST` | `/persisted/{id}/ask` | Ask a question (RAG answer + citations; guardrails and rate limit) |
| `GET` | `/persisted/{id}/audio` | Stream the saved audio |
| `GET` | `/health` | Health check (used by Render) |
| `GET` | `/info` | Application name and running version |

## Getting started

### 1. Prerequisites

- Python 3.11
- Node.js 20.9+ (for the Next.js frontend)
- Accounts and keys for Azure Speech, Google Gemini, MongoDB Atlas and Pinecone
- Optional: Langfuse and LangSmith for tracing; Docker to run the backend image

### 2. Install

```bash
git clone git@github.com:ravikiran-cloudai/voice-intelligence-ai.git
cd voice-intelligence-ai
python -m venv .venv
# Windows: .venv\Scripts\activate    macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt

cd frontend
npm install
cd ..
```

### 3. Configure

Create a `.env` file in the project root. It is git-ignored and kept out of the Docker image, so never commit it.

```env
APP_NAME=Voice Intelligence AI
APP_ENV=development
MAX_UPLOAD_MB=25
# Websites allowed to call the API from a browser (comma-separated)
CORS_ORIGINS=http://localhost:3000

AZURE_SPEECH_KEY=
AZURE_SPEECH_REGION=
AZURE_SPEECH_ENDPOINT=
AZURE_SPEECH_MODEL=
AZURE_SPEECH_API_VERSION=

GOOGLE_API_KEY=
GEMINI_MODEL=
SUMMARY_PROMPT_VERSION=
ANALYSIS_PROMPT_VERSION=

MONGODB_URI=
MONGODB_DATABASE=

PINECONE_API_KEY=
PINECONE_INDEX_NAME=
PINECONE_CLOUD=
PINECONE_REGION=
PINECONE_EMBEDDING_MODEL=
PINECONE_EMBEDDING_DIMENSION=
PINECONE_METRIC=
PINECONE_NAMESPACE=

# Optional tracing
LANGSMITH_TRACING=
LANGSMITH_API_KEY=
LANGSMITH_PROJECT=
LANGFUSE_PUBLIC_KEY=
LANGFUSE_SECRET_KEY=
LANGFUSE_BASE_URL=
```

`APP_VERSION` is optional locally (it defaults to `dev`); release images set it automatically.

**`CORS_ORIGINS`**: the websites allowed to call the API from a browser, separated by commas. If it isn't set, only `http://localhost:3000` is allowed.

| Where | Value |
|---|---|
| Your PC (`.env`) | `http://localhost:3000` |
| Render (Environment tab) | `https://voice.ravikiran.dpdns.org,https://voice-intelligence-ai.vercel.app,http://localhost:3000` |

Write each address exactly as the browser shows it: with `https://` and no `/` at the end.

### 4. Run

Start the backend and the frontend in two terminals:

```bash
# Terminal 1: FastAPI backend (port 8000)
uvicorn app.main:app --reload

# Terminal 2: Next.js frontend (port 3000)
cd frontend
npm run dev
```

- Dashboard: <http://localhost:3000>
- API docs: <http://127.0.0.1:8000/docs>

Locally the frontend forwards `/persisted/*`, `/health` and `/docs` to the backend (see `frontend/next.config.ts`).
In production, `NEXT_PUBLIC_API_URL` makes the browser call the API directly, allowed by `CORS_ORIGINS`.

**Or run the backend in Docker:**

```bash
docker build -t voice-backend .
docker run --rm -p 8001:8000 --env-file .env voice-backend
```

### 5. Try it

1. Upload `samples/sample_meeting.wav`, `samples/sample_meeting.mp3` or `samples/sample_meeting.m4a` (or record yourself).
2. Click **Process all** (or run **Transcribe**, **Analyze** and **Index for AI chat** one by one).
3. Ask a question in the AI assistant, for example *"What action items were discussed?"*.
4. Open an evidence source and click a timestamp to hear that moment.

### 6. Tests

```bash
python -m pytest tests/test_guardrails.py -q
```

## Deployment and releases

| Part | Where | How it updates |
|---|---|---|
| Frontend | Vercel, root directory `frontend`, `NEXT_PUBLIC_API_URL` set to the API | Every push to `main` |
| Backend | Render web service running the Docker image from Docker Hub | The release workflow |
| Domain | `voice.ravikiran.dpdns.org`: CNAME to Vercel in DigitalPlat DNS | Manual (one time) |

**Releasing the backend:** GitHub → **Actions** → **Backend image** → **Run workflow** on `main`, with a version (e.g. `1.0.8`) and a one-line note.
The workflow then:

1. runs the tests and checks the version is new;
2. builds the image and scans it with **Trivy** and **Grype**, stopping on fixable HIGH or CRITICAL vulnerabilities;
3. pushes one image tag, `sha-<commit>-v<version>`, to Docker Hub;
4. creates the git tag and a GitHub Release;
5. saves the new image on the Render service through the Render API and deploys it; Render switches traffic after `/health` answers.

Pushes to `main` without a version only run the tests. Required GitHub settings: secrets `DOCKERHUB_USERNAME`, `DOCKERHUB_TOKEN`, `RENDER_API_KEY`, and the variable `RENDER_SERVICE_ID`.

## Project structure

```
app/
  api/          FastAPI routers (recordings, persistence, RAG, playback)
  analysis/     LangChain chains, versioned prompts, transcript chunking
  guardrails/   Rate limits, input checks, PII redaction, transcript sanitising, output checks
  providers/    Azure Speech, Gemini and Pinecone clients
  services/     Business logic (audio, persistence, RAG, Q&A)
  db/           MongoDB client, indexes and repositories
  schemas/      Pydantic models (transcript, report, Q&A, ...)
  main.py       App entry point, CORS and rate limiting
frontend/       Next.js + TypeScript dashboard (see frontend/README.md)
  public/       Interactive architecture pages (architecture.html, pipeline-flow.html)
evals/          Prompt and model experiments on a fixed recording
finetune/       Fine-tuning by distillation: data preparation and labelling
tests/          Guardrail tests (run in CI) and demo scripts
docs/           ARCHITECTURE.md and README screenshots
Dockerfile      Backend image (security updates, no secrets, no pip at runtime)
.github/workflows/backend-image.yml   Tests, release, security scans and deploy
```

## Security notes

- Cloud credentials stay on the backend (Render environment). The frontend contains no secrets.
- `.env` is excluded by `.gitignore` and `.dockerignore`; secrets are passed at run time, never baked into images.
- CORS allows only the known frontend addresses; guardrails and rate limits protect every AI call.
- Release images are scanned with Trivy and Grype before publishing; GitHub Actions are pinned to commit SHAs.
- The demo has no user accounts yet: use only authorized test audio. Authentication is the next planned feature.

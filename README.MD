# Voice Intelligence AI

Turn meeting recordings into searchable, evidence-backed insights.
Record or upload a meeting, get a transcript, an AI-generated meeting report
(summary, decisions, action items, risks, open questions), and ask questions
about the meeting in a chat. Every answer cites the transcript segments it came from.

![Voice Intelligence AI dashboard](docs/images/dashboard.png)

*The dashboard: recording library (left), the meeting with its processing pipeline,
waveform player and AI meeting report (centre), and the AI assistant answering
with evidence citations (right).*

---

## Features

- **Capture:** record from the microphone in the browser (mono 16 kHz WAV, up to 5 minutes) or drag and drop an audio file (MP3, M4A, WAV, AAC, OGG, FLAC, WebM and more). Uploads are converted to 16 kHz mono WAV with ffmpeg.
- **Transcribe:** speech to text with **Azure Speech**, split into time-stamped segments with speaker IDs.
- **Analyze:** **Gemini** via **LangChain** produces a structured meeting report: summary, decisions, action items (owner and deadline), risks and open questions. Every item links back to the transcript segments that support it.
- **Ask (RAG):** the transcript is chunked, embedded and indexed in **Pinecone**. Questions are answered only from retrieved evidence, with citations and clickable timestamps that play the audio from that moment.
- **Persist:** recordings, transcripts and reports are stored in **MongoDB Atlas**.
- **Dashboard:** Next.js + React + TypeScript with light and dark themes, a searchable library, one-click *Process all*, a waveform player with a transcript that follows playback, Markdown export of the report, a responsive layout and notifications.

## How it works

```
 Browser (dashboard)
   │  record / upload audio (MP3, M4A, WAV, ...)
   ▼
 FastAPI ──► ffmpeg (16 kHz mono WAV) ──► Azure Speech ──► Transcript (segments + timestamps)
   │                              │
   │                              ├──► Gemini + LangChain ──► Meeting report
   │                              │
   │                              └──► Chunk ─► Pinecone (embed + index)
   │
   ├──► MongoDB Atlas (recordings, transcripts, reports)
   │
   └──► Ask: question ─► Pinecone retrieve ─► Gemini answer + citations
```

## Tech stack

| Layer | Technology |
|---|---|
| API | FastAPI, Uvicorn, Pydantic |
| Audio conversion | ffmpeg (bundled via `imageio-ffmpeg`) |
| Speech to text | Azure Speech |
| LLM | Google Gemini (`google-genai`, `langchain-google-genai`) |
| Orchestration | LangChain |
| Vector search | Pinecone |
| Database | MongoDB Atlas (`pymongo`) |
| Frontend | Next.js (App Router), React, TypeScript |

## API overview

All routes are listed with interactive docs at `/docs` once the server is running.

| Method | Route | Purpose |
|---|---|---|
| `POST` | `/persisted/upload` | Upload an audio recording (converted to 16 kHz mono WAV) |
| `GET` | `/persisted` | List recordings |
| `GET` | `/persisted/{id}` | Get one recording |
| `POST` | `/persisted/{id}/transcribe` | Transcribe with Azure Speech |
| `GET` | `/persisted/{id}/transcript` | Get the saved transcript |
| `POST` | `/persisted/{id}/analyze` | Generate the meeting report |
| `GET` | `/persisted/{id}/report` | Get the saved report |
| `POST` | `/persisted/{id}/index` | Chunk and index the transcript in Pinecone |
| `POST` | `/persisted/{id}/retrieve` | Retrieve the most relevant chunks |
| `POST` | `/persisted/{id}/ask` | Ask a question (RAG answer + citations) |
| `GET` | `/persisted/{id}/audio` | Stream the saved audio |
| `GET` | `/health` | Health check |

## Getting started

### 1. Prerequisites

- Python 3.10+
- Node.js 20.9+ (for the Next.js frontend)
- Accounts and keys for Azure Speech, Google Gemini, MongoDB Atlas and Pinecone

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

Create a `.env` file in the project root. It is git-ignored, so never commit it.

```env
APP_NAME=Voice Intelligence AI
APP_VERSION=0.1.0
APP_ENV=development
MAX_UPLOAD_MB=25

AZURE_SPEECH_KEY=
AZURE_SPEECH_REGION=
AZURE_SPEECH_ENDPOINT=
AZURE_SPEECH_MODEL=
AZURE_SPEECH_API_VERSION=

GOOGLE_API_KEY=
GEMINI_MODEL=
SUMMARY_PROMPT_VERSION=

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
```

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

The frontend proxies `/persisted/*`, `/health` and `/docs` to the backend (see `frontend/next.config.ts`),
so the browser never needs CORS or credentials.

### 5. Try it

1. Upload `samples/sample_meeting.wav`, `samples/sample_meeting.mp3` or `samples/sample_meeting.m4a` (or record yourself).
2. Click **Process all** (or run **Transcribe**, **Analyze** and **Index for AI chat** one by one).
3. Ask a question in the AI assistant, for example *"What action items were discussed?"*.
4. Open an evidence source and click a timestamp to hear that moment.

## Project structure

```
app/
  api/          FastAPI routers (recordings, persistence, RAG, playback)
  analysis/     LangChain chains, prompts, transcript chunking
  providers/    Azure Speech, Gemini and Pinecone clients
  services/     Business logic (persistence, RAG, Q&A, audio)
  db/           MongoDB client, indexes and repositories
  schemas/      Pydantic models (transcript, report, Q&A, ...)
  main.py       App entry point; serves the dashboard at /dashboard
frontend/       Next.js + TypeScript dashboard (see frontend/README.md)
samples/        Sample meeting audio
tests/          Demo and integration scripts
docs/images/    README screenshots
```

## Security notes

- Cloud credentials stay on the backend. The browser only talks to this API.
- `.env`, local audio storage and virtual environments are excluded by `.gitignore`.
- Intended for local development with authorized test audio.

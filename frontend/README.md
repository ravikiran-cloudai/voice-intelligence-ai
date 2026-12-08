# Voice Intelligence AI — frontend

Next.js (App Router) + React + TypeScript dashboard for the FastAPI backend.

## Run

```bash
npm install
npm run dev          # http://localhost:3000
```

The FastAPI backend must be running (default `http://127.0.0.1:8000`).
The browser only calls same-origin paths (`/persisted/*`, `/health`, `/docs`); `next.config.ts`
rewrites proxy them to the backend, so no CORS setup or cloud credentials are needed here.
Point at another backend with `BACKEND_URL=http://host:port npm run dev`.

| Script | What it does |
|---|---|
| `npm run dev` | Development server with hot reload |
| `npm run build` | Type-check and production build |
| `npm start` | Serve the production build |
| `npm run lint` | ESLint |

## Structure

```
src/
  app/
    layout.tsx        HTML shell, theme-before-paint script, global CSS
    page.tsx          Renders the dashboard
    globals.css       Design tokens, light/dark themes, all component styles
  components/
    Dashboard.tsx     State and orchestration (selection, pipeline, upload, recording)
    Sidebar.tsx       Navigation and backend health
    Topbar.tsx        Title, activity indicator, theme toggle
    Library.tsx       Searchable recording list
    Pipeline.tsx      Transcribe / Analyze / Index step cards with descriptions
    Player.tsx        Audio player with waveform seek bar
    ReportView.tsx    Meeting report: metrics, summary, decisions, actions, risks
    TranscriptView.tsx  Segments, search, follow-playback highlight
    Assistant.tsx     AI chat with suggested questions and evidence citations
    CaptureDialog.tsx Microphone recording and audio upload
    Toasts.tsx        Notifications (context + portal)
    Icon.tsx          Inline SVG icon set
  lib/
    api.ts            Typed API client
    types.ts          TypeScript mirrors of the backend's Pydantic schemas
    recorder.ts       Microphone capture -> 16 kHz mono WAV (AudioWorklet)
    markdown.ts       Report -> Markdown export
    format.ts         Time, size and date formatting
```

When the backend's Pydantic models change, update `src/lib/types.ts` to match.

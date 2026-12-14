# Architecture and end-to-end pipeline

How Voice Intelligence AI works, from a meeting recording to answers, and from a code change to production.
GitHub draws the diagrams below automatically from Mermaid code. Read every flow from **left to right**.

**Interactive versions:** [architecture](https://voice.ravikiran.dpdns.org/architecture.html) ·
[step-by-step flow](https://voice.ravikiran.dpdns.org/pipeline-flow.html), with step-through buttons for presenting.

| | |
|---|---|
| Frontend | <https://voice.ravikiran.dpdns.org> (Next.js on Vercel) |
| Backend API | <https://voice-intelligence-api.onrender.com> (FastAPI in Docker on Render) |
| Current backend release | v1.0.7 |

---

## 1. Tools used

| Category | Tools |
|---|---|
| Frontend | Next.js, React, TypeScript, Vercel |
| Backend | Python 3.11, FastAPI, Pydantic, FFmpeg |
| AI | Azure AI Speech, Google Gemini, LangChain |
| Data | MongoDB Atlas, Pinecone |
| Safety | Guardrails module (`app/guardrails/`), slowapi rate limits, CORS |
| Observability | Langfuse, LangSmith |
| Quality | pytest, evals, Google Colab and Unsloth (fine-tuning experiment) |
| Packaging and CI/CD | Docker, Docker Hub, GitHub Actions, GitHub Releases |
| Security scans | Trivy, Grype |
| Hosting and DNS | Render, Vercel, DigitalPlat DNS, automatic HTTPS |

## 2. System architecture

The browser loads pages from Vercel and calls the API on Render directly.
All keys live on Render; the frontend holds none.

```mermaid
flowchart LR
  subgraph U["User"]
    B["Browser"]
    DNS["voice.ravikiran.dpdns.org<br/>DigitalPlat DNS (CNAME)"]
  end
  subgraph F["Frontend: Vercel"]
    N["Next.js + React<br/>TypeScript"]
  end
  subgraph A["Backend: Render (Docker)"]
    API["FastAPI"]
    G["Guardrails<br/>rate limit, input, PII,<br/>sanitising, output"]
    FF["FFmpeg<br/>16 kHz mono WAV"]
  end
  subgraph C["Cloud services"]
    AZ["Azure AI Speech<br/>transcription + speakers"]
    GM["Gemini via LangChain<br/>reports + answers"]
    PC[("Pinecone<br/>vector search")]
    MG[("MongoDB Atlas<br/>recordings, transcripts, analyses")]
    TR["Langfuse + LangSmith<br/>LLM tracing"]
  end
  B --> DNS --> N
  N -- "API calls (CORS)" --> API
  API --> G
  API --> FF
  API --> AZ
  G --> GM
  API --> PC
  API --> MG
  GM -.-> TR
```

Why the browser calls the API directly: transcription and analysis can take minutes and uploads reach 25 MB,
which a proxy would cut off. CORS on the API allows only the known frontend addresses.

---

## 3. From meeting audio to a searchable meeting

```mermaid
flowchart LR
  S1["1. Record or upload<br/>(browser)"] --> S2{"2. Check file<br/>size, type"}
  S2 -- "too big / not audio" --> X1["413 / 415 error"]
  S2 -- ok --> S3["3. Convert<br/>FFmpeg"]
  S3 --> S4[("4. Save recording<br/>MongoDB")]
  S4 --> S5["5. Transcribe<br/>Azure Speech"]
  S5 --> S6{{"6. Clean transcript<br/>PII redaction,<br/>hidden instructions"}}
  S6 --> S7["7. Analyze<br/>Gemini, prompt v2"]
  S7 --> S8[("8. Save report<br/>MongoDB")]
  S8 --> S9[("9. Index<br/>Pinecone chunks")]
  S9 --> S10(["10. Ready:<br/>transcript, report, chat"])
```

| Step | What happens | Tools |
|---|---|---|
| 1. Record or upload | The user records in the browser or picks an audio file | Next.js |
| 2. Check the file | Too big (over 25 MB) or not audio is refused before any work | FastAPI |
| 3. Convert | Any format becomes 16 kHz mono WAV, the format speech models expect | FFmpeg |
| 4. Save the recording | File stored; record created in `recordings` | MongoDB |
| 5. Transcribe | Text segments with speaker IDs and timestamps, saved in `transcripts` | Azure AI Speech |
| 6. Clean the transcript | Emails, phones, cards and IPs masked; instructions hidden in speech neutralised | `pii.py`, `transcript_checks.py` |
| 7. Analyze | Structured report: summary, decisions, action items, risks, open questions, each citing segment IDs | Gemini, LangChain |
| 8. Save the report | Stored with prompt version, model and time; the newest is shown | MongoDB `analyses` |
| 9. Index | Transcript cut into small overlapping chunks, embedded and stored for meaning-based search | Pinecone |
| 10. Ready | Transcript with speakers, audio player, report, and the AI assistant | Next.js |

---

## 4. Asking a question (RAG with guardrails)

```mermaid
flowchart LR
  Q1["1. Ask a question"] --> Q2{"2. Rate limit<br/>100 / min"}
  Q2 -- "too many" --> X2["429 please wait"]
  Q2 -- ok --> Q3{"3. Check question<br/>injection, secrets,<br/>max 200 chars"}
  Q3 -- blocked --> X3["400 with reason"]
  Q3 -- ok --> Q4[("4. Retrieve top 3 chunks<br/>Pinecone")]
  Q4 --> Q5{{"5. Clean evidence<br/>PII, hidden instructions"}}
  Q5 --> Q6["6. Generate answer<br/>Gemini, evidence only"]
  Q6 --> Q7{"7. Check answer<br/>leaks, links, scripts, PII"}
  Q7 --> Q8(["8. Answer + citations<br/>click to play the moment"])
```

| Step | What happens | Code |
|---|---|---|
| 2. Rate limit | Too many questions from one client in a minute are refused, protecting AI credits | `app/guardrails/rate_limit.py` |
| 3. Check the question | Blocks prompt injection ("ignore your rules…") and requests for secrets | `input_checks.py` |
| 4. Retrieve | The chunks closest in meaning to the question (top-k, default 3) | `app/services/rag.py` |
| 5. Clean the evidence | Redacts personal data and neutralises instructions inside retrieved text | `pii.py`, `transcript_checks.py` |
| 6. Generate | Gemini answers only from the evidence, as claims citing segment IDs, or says there is not enough evidence | `app/services/qa.py` |
| 7. Check the answer | Blocks prompt leaks, links, markdown images and scripts; redacts PII | `output_checks.py` |

78 tests in `tests/test_guardrails.py` cover these rules and run on every push.

---

## 5. From a code change to production (CI/CD)

```mermaid
flowchart LR
  C1["1. Commit + push<br/>to main"] --> C2["2. Tests<br/>78 guardrail tests"]
  C2 --> C3["3. Release button<br/>version + note"]
  C3 --> C4["4. Build image<br/>not pushed yet"]
  C4 --> C5{"5. Trivy scan"}
  C5 -- "fixable HIGH/CRITICAL" --> STOP["Release stopped"]
  C5 -- clean --> C6{"6. Grype scan"}
  C6 -- "fixable HIGH" --> STOP
  C6 -- clean --> C7[("7. Docker Hub<br/>sha-commit-vX.Y.Z")]
  C7 --> C8["8. Git tag +<br/>GitHub Release"]
  C8 --> C9["9. Render API<br/>save image + deploy"]
  C9 --> C10{"10. Render checks<br/>/health"}
  C10 -- ok --> C11(["11. Live"])
  C1 -. "every push" .-> V["Vercel rebuilds<br/>the frontend"]
```

| Step | What happens |
|---|---|
| 2. Tests | Every push and pull request runs the 78 guardrail tests with dummy settings, so no real keys are needed in CI |
| 3. Release button | GitHub Actions → *Backend image* → Run workflow on `main` with a version (e.g. `1.0.7`) and a one-line note; the run is named `Release v1.0.7 : <note>` |
| 4. Build | Docker builds the backend with Debian security updates, the version baked in, and pip removed |
| 5–6. Security gates | Trivy and Grype look for known vulnerabilities (CVEs) and secrets; any fixable HIGH or CRITICAL finding stops the release. Release 1.0.5 was blocked with 11 HIGH CVEs, fixed, and re-released |
| 7. Publish | One immutable image tag per release, e.g. `sha-fd75f57-v1.0.7`; no `latest` |
| 8. Tag + Release | `gh release create` adds the git tag and release notes |
| 9. Deploy | The Render API saves the new image on the service, then deploys exactly that image |
| 10. Health check (done by Render) | Traffic moves only after `/health` answers; a broken version never goes live |

Third-party actions are pinned to full commit SHAs. Secrets live only in GitHub Secrets and Render.

---

## 6. Quality: evals, fine-tuning and tracing

```mermaid
flowchart LR
  E1["Baseline report<br/>prompt v1"] --> E2["Experiment 2<br/>prompt v2"] --> E3["Experiment 3<br/>Gemini Flash + v2"] --> E4(["Production settings<br/>changed by config"])
  D1["QMSum meetings"] --> D2["Gemini labels<br/>(teacher)"] --> D3["JSONL dataset"] --> D4["LoRA on Colab<br/>(student)"] --> D5["Evaluate:<br/>not yet reliable JSON"]
```

- **Evals** (`evals/`): one fixed recording, one change per experiment, results saved and compared.
- **Fine-tuning by distillation** (`finetune/`): an experiment; Gemini stays in production until a student model returns reliable JSON.
- **Tracing:** Langfuse and LangSmith record every LLM call with tags (analysis, summary, qa).

---

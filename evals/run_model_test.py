"""Test A: run one recording through the analysis chain with one or more models.
Nothing is saved to MongoDB; results go to evals/results/<out>/."""
import argparse
import json
from pathlib import Path
import time

from app.config import settings
from app.db.client import get_database
from app.db.repositories import RecordingRepository, TranscriptRepository
from app.analysis.chains import analyze_structured
from app.schemas.transcript import Transcript
from app.providers.gemini import EXTRA_TAGS

# Test data: transcripts saved here once, so experiments run without MongoDB.
DATA_DIR = Path("evals/data")


def find_recording(prefix: str):
    for rec in RecordingRepository(get_database()).list_recent(limit=50):
        if str(rec.recording_id).startswith(prefix):
            return rec
    raise SystemExit(f"No recording id starts with '{prefix}'")


def load_transcript(prefix: str) -> tuple[str, Transcript]:
    """Use the saved local copy if there is one; otherwise read MongoDB once and save it."""
    for path in DATA_DIR.glob(f"{prefix}*.json"):
        saved = json.loads(path.read_text(encoding="utf-8"))
        return saved["file"], Transcript.model_validate(saved["transcript"])

    rec = find_recording(prefix)
    transcript = TranscriptRepository(get_database()).get(rec.recording_id)
    if transcript is None:
        raise SystemExit(f"Recording '{prefix}' has no transcript yet. Transcribe it first.")

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    path = DATA_DIR / f"{rec.recording_id}.json"
    path.write_text(json.dumps(
        {"file": rec.original_filename, "transcript": transcript.model_dump(mode="json")},
        indent=2, ensure_ascii=False,
    ), encoding="utf-8")
    print(f"Saved test data to {path}")
    return rec.original_filename, transcript

def analyze_with_retry(transcript, attempts: int = 4):
    """Gemini sometimes answers 503 (busy). Wait and try again: 15s, 30s, 60s."""
    for attempt in range(1, attempts + 1):
        try:
            return analyze_structured(transcript)
        except Exception as exc:
            busy = "503" in str(exc) or "UNAVAILABLE" in str(exc)
            if not busy or attempt == attempts:
                raise
            wait = 15 * 2 ** (attempt - 1)
            print(f"  model busy, retrying in {wait}s (attempt {attempt}/{attempts})")
            time.sleep(wait)


def main() -> None:
    EXTRA_TAGS.append("eval")
    parser = argparse.ArgumentParser()
    parser.add_argument("recording", help="first characters of the recording_id, e.g. 9cfe2a73")
    parser.add_argument("--models", nargs="+", default=[settings.gemini_model])
    parser.add_argument("--prompt", default=settings.analysis_prompt_version)
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("--out", default="testA")
    args = parser.parse_args()

    filename, transcript = load_transcript(args.recording)
    out_dir = Path("evals/results") / args.out
    out_dir.mkdir(parents=True, exist_ok=True)

    # Changes the settings only inside this script; the server and .env are untouched.
    settings.analysis_prompt_version = args.prompt

    print(f"{filename} | prompt {args.prompt}\n")
    print(f"{'model':26} run  decisions  actions  risks  questions")

    for model in args.models:
        settings.gemini_model = model
        for run in range(1, args.runs + 1):
            analysis = analyze_with_retry(transcript)
            print(f"{model:26} {run:>3}  {len(analysis.decisions):>9}  {len(analysis.action_items):>7}"
                  f"  {len(analysis.risks):>5}  {len(analysis.open_questions):>9}")
            name = f"{Path(filename).stem}_{model}_{args.prompt}_run{run}.json"
            (out_dir / name).write_text(
                json.dumps(analysis.model_dump(mode="json"), indent=2, ensure_ascii=False),
                encoding="utf-8",
            )

    print(f"\nSaved to {out_dir}")


if __name__ == "__main__":
    main()
"""Save the latest report for each recording, as the baseline to compare prompt versions against."""
import json
import sys
from pathlib import Path

from app.db.client import get_database
from app.db.repositories import AnalysisRepository, RecordingRepository, TranscriptRepository

OUT_DIR = Path("evals/results") / (sys.argv[1] if len(sys.argv) > 1 else "v1")


def main() -> None:
    db = get_database()
    recordings = RecordingRepository(db).list_recent(limit=50)
    transcripts = TranscriptRepository(db)
    reports = AnalysisRepository(db)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    saved = 0

    for rec in recordings:
        report = reports.latest(rec.recording_id)
        transcript = transcripts.get(rec.recording_id)
        if report is None or transcript is None:
            continue

        out = {
            "recording_id": str(rec.recording_id),
            "file": rec.original_filename,
            "prompt_version": report.prompt_version,
            "model": report.model,
            "transcript": [s.model_dump(mode="json") for s in transcript.segments],
            "analysis": report.analysis.model_dump(mode="json"),
        }
        path = OUT_DIR / f"{Path(rec.original_filename).stem}_{str(rec.recording_id)[:8]}.json"
        path.write_text(json.dumps(out, indent=2, ensure_ascii=False), encoding="utf-8")
        print(f"saved {path}")
        saved += 1

    print(f"{saved} report(s) saved to {OUT_DIR}")


if __name__ == "__main__":
    main()
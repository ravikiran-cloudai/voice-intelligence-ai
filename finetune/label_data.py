"""Step 2: the teacher (gemini-3.8-flash + prompt v2) writes the "correct" report for each meeting.
Input : finetune/data/transcripts/{split}/*.json   (shortest meetings first)
Output: finetune/data/labels/{split}/<meeting>.json"""
import argparse
import json
from pathlib import Path

from app.analysis.meeting import validate_references, validate_transcript
from app.config import settings
from app.providers.gemini import EXTRA_TAGS
from app.schemas.transcript import Transcript
from evals.run_model_test import analyze_with_retry

TEACHER_MODEL = "gemini-3.8-flash"
PROMPT_VERSION = "v2"
IN_DIR = Path("finetune/data/transcripts")
OUT_DIR = Path("finetune/data/labels")


def shortest(split: str, count: int) -> list[Path]:
    """The `count` shortest meetings of a split, so they fit a small model later."""
    paths = (IN_DIR / split).glob("*.json")
    by_size = sorted(paths, key=lambda p: len(json.loads(p.read_text(encoding="utf-8"))["transcript"]["text"]))
    return by_size[:count]


def label(path: Path, out_dir: Path) -> str:
    out = out_dir / path.name
    if out.exists():
        return "skip (already labelled)"

    saved = json.loads(path.read_text(encoding="utf-8"))
    transcript = Transcript.model_validate(saved["transcript"])

    analysis = analyze_with_retry(transcript)
    validate_references(analysis, validate_transcript(transcript))   # reject invented segment IDs

    out.write_text(json.dumps({
        "file": saved["file"],
        "teacher_model": TEACHER_MODEL,
        "prompt_version": PROMPT_VERSION,
        "analysis": analysis.model_dump(mode="json"),
    }, indent=2, ensure_ascii=False), encoding="utf-8")
    a = analysis
    return f"D{len(a.decisions)} A{len(a.action_items)} R{len(a.risks)} Q{len(a.open_questions)}"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--train", type=int, default=38)
    parser.add_argument("--val", type=int, default=6)
    parser.add_argument("--test", type=int, default=6)
    args = parser.parse_args()

    # Only inside this script: the app's .env is untouched.
    EXTRA_TAGS.append("labelling")
    settings.gemini_model = TEACHER_MODEL
    settings.analysis_prompt_version = PROMPT_VERSION

    done = failed = 0
    for split, count in (("train", args.train), ("val", args.val), ("test", args.test)):
        out_dir = OUT_DIR / split
        out_dir.mkdir(parents=True, exist_ok=True)
        for i, path in enumerate(shortest(split, count), start=1):
            try:
                result = label(path, out_dir)
                done += 1
            except Exception as exc:          # one bad meeting must not stop the other 49
                result = f"FAILED: {type(exc).__name__}: {str(exc)[:80]}"
                failed += 1
            print(f"{split:5} {i:2}/{count}  {path.stem:12} {result}")

    print(f"\nDone: {done} labelled, {failed} failed. Saved to {OUT_DIR}")


if __name__ == "__main__":
    main()
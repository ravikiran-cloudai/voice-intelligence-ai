"""Step 1: convert QMSum meetings into this app's Transcript format.
Input : finetune/raw/qmsum/data/ALL/{train,val,test}/*.json
Output: finetune/data/transcripts/{train,val,test}/<meeting>.json"""
import json
import re
from pathlib import Path

from app.schemas.transcript import Transcript

RAW_DIR = Path("finetune/raw/qmsum/data/ALL")
OUT_DIR = Path("finetune/data/transcripts")

# QMSum marks noises and hesitations like {vocalsound} or {disfmarker}; remove them.
MARKERS = re.compile(r"\{[^}]*\}")
SPACES = re.compile(r"\s+")


def clean(text: str) -> str:
    text = MARKERS.sub(" ", text)
    text = SPACES.sub(" ", text)
    return text.replace(" ,", ",").replace(" .", ".").replace(" ?", "?").strip()


def convert(meeting: dict) -> Transcript:
    speakers: dict[str, int] = {}
    segments = []
    for turn in meeting["meeting_transcripts"]:
        text = clean(turn["content"])
        if not text:
            continue
        speaker_id = speakers.setdefault(turn["speaker"], len(speakers))
        segments.append({
            "segment_id": len(segments) + 1,
            "speaker_id": speaker_id,
            "start_ms": 0,       # QMSum has no timestamps
            "duration_ms": 0,
            "text": text,
        })
    return Transcript.model_validate({
        "text": " ".join(s["text"] for s in segments),
        "duration_ms": 0,
        "segments": segments,
    })


def main() -> None:
    for split in ("train", "val", "test"):
        out = OUT_DIR / split
        out.mkdir(parents=True, exist_ok=True)
        sizes = []
        for path in sorted((RAW_DIR / split).glob("*.json")):
            meeting = json.loads(path.read_text(encoding="utf-8"))
            transcript = convert(meeting)
            (out / path.name).write_text(json.dumps(
                {"file": path.stem, "transcript": transcript.model_dump(mode="json")},
                ensure_ascii=False,
            ), encoding="utf-8")
            sizes.append(len(transcript.text))
        sizes.sort()
        print(f"{split:5}: {len(sizes):3} meetings | characters min {sizes[0]:,}  "
              f"median {sizes[len(sizes) // 2]:,}  max {sizes[-1]:,}")
    print(f"Saved to {OUT_DIR}")


if __name__ == "__main__":
    main()
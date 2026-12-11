"""Step 3: turn each (transcript, teacher report) pair into one chat example.
Input : finetune/data/transcripts/{split}/*.json + finetune/data/labels/{split}/*.json
Output: finetune/data/jsonl/{split}.jsonl  (one example per line)"""
import json
from pathlib import Path

from app.analysis.prompts import load_analysis_prompt

TRANSCRIPTS = Path("finetune/data/transcripts")
LABELS = Path("finetune/data/labels")
OUT_DIR = Path("finetune/data/jsonl")

# The rules the student learns to follow: the same v2 prompt the teacher used.
SYSTEM_PROMPT = load_analysis_prompt("v2")


def format_transcript(transcript: dict) -> str:
    """Compact text instead of raw JSON: '[12] Speaker 1: text'. Fewer tokens for a small model."""
    return "\n".join(
        f"[{s['segment_id']}] Speaker {s['speaker_id']}: {s['text']}"
        for s in transcript["segments"]
    )


def build_example(transcript: dict, analysis: dict) -> dict:
    return {
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": format_transcript(transcript)},
            {"role": "assistant", "content": json.dumps(analysis, ensure_ascii=False)},
        ]
    }


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for split in ("train", "val", "test"):
        lines, longest = [], 0
        for label_path in sorted((LABELS / split).glob("*.json")):
            label = json.loads(label_path.read_text(encoding="utf-8"))
            saved = json.loads((TRANSCRIPTS / split / label_path.name).read_text(encoding="utf-8"))
            example = build_example(saved["transcript"], label["analysis"])
            lines.append(json.dumps(example, ensure_ascii=False))
            longest = max(longest, sum(len(m["content"]) for m in example["messages"]))

        (OUT_DIR / f"{split}.jsonl").write_text("\n".join(lines) + "\n", encoding="utf-8")
        # About 4 characters per token for English text.
        print(f"{split:5}: {len(lines):2} examples | longest about {longest // 4:,} tokens")

    print(f"Saved to {OUT_DIR}")


if __name__ == "__main__":
    main()
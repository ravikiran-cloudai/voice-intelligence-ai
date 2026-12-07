
from pathlib import Path


PROMPT_DIR = Path(__file__).resolve().parent


SUMMARY_PROMPTS = {
    "v1": "meeting_summary_v1.txt",
    "v2": "meeting_summary_v2.txt"
}


def load_summary_prompt(version: str) -> str:

    if version not in SUMMARY_PROMPTS:
        raise ValueError(
            f"Unknown prompt version: {version}"
        )

    path = PROMPT_DIR / SUMMARY_PROMPTS[version]

    prompt = path.read_text(
        encoding="utf-8"
    ).strip()

    if not prompt:
        raise ValueError("Prompt file is empty")

    return prompt


def load_analysis_prompt() -> str:

    path = PROMPT_DIR / "meeting_analysis_v1.txt"

    prompt = path.read_text(
        encoding="utf-8"
    ).strip()

    return prompt
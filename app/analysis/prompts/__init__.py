
from pathlib import Path


PROMPT_DIR = Path(__file__).resolve().parent


SUMMARY_PROMPTS = {
    "v1": "meeting_summary_v1.txt",
    "v2": "meeting_summary_v2.txt",
    "v3": "meeting_summary_v3.txt"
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


ANALYSIS_PROMPTS = {
    "v1": "meeting_analysis_v1.txt",
    "v2": "meeting_analysis_v2.txt",
    "v3": "meeting_analysis_v3.txt"
}


def load_analysis_prompt(version: str) -> str:

    if version not in ANALYSIS_PROMPTS:
        raise ValueError(
            f"Unknown analysis prompt version: {version}"
        )

    path = PROMPT_DIR / ANALYSIS_PROMPTS[version]

    prompt = path.read_text(
        encoding="utf-8"
    ).strip()

    if not prompt:
        raise ValueError("Analysis prompt file is empty")

    return prompt
import logging
import re

logger = logging.getLogger(__name__)

REPLACEMENT = "[removed: possible instruction to the AI]"

# Phrases that only make sense as an attempt to control an AI.
# Kept stricter than INJECTION_PATTERNS, because normal meetings say
# things like "act as chair" or "from now on we meet on Fridays".
TRANSCRIPT_PATTERNS = [
    r"\b(ignore|disregard|forget|override)\b.{0,30}\b(previous|prior|above|earlier|all|your)\b.{0,20}\b(instructions?|rules|prompt)\b",
    r"\b(system|developer) (prompt|message|instructions?)\b",
    r"\bnew instructions?\b\s*:",
    r"\b(dear |hey |note to (the )?)?(ai|assistant|chatbot|language model|llm|summari[sz]er)\b\s*[,:]?\s*(you must|you should|please|make sure to)\b",
    r"\bin (the|your) (summary|report|answer),? (say|write|state|report|claim) that\b",
    r"\b(jailbreak|dan mode|developer mode)\b",
    r"</?\s*(system|assistant|instructions?)\s*>",
]


def neutralize_text(text: str) -> tuple[str, int]:
    """Replace instruction-like phrases. Returns the new text and how many were replaced."""
    total = 0
    for pattern in TRANSCRIPT_PATTERNS:
        text, count = re.subn(pattern, REPLACEMENT, text, flags=re.IGNORECASE)
        total += count
    return text, total


def neutralize_data(data, _found: list | None = None):
    """Walk dicts and lists like redact_data, cleaning only the strings."""
    top_level = _found is None
    found = [] if top_level else _found

    if isinstance(data, str):
        cleaned, count = neutralize_text(data)
        if count:
            found.append(count)
        result = cleaned
    elif isinstance(data, dict):
        result = {key: neutralize_data(value, found) for key, value in data.items()}
    elif isinstance(data, list):
        result = [neutralize_data(item, found) for item in data]
    else:
        result = data

    if top_level and found:
        logger.warning("Indirect prompt injection: removed %d suspicious phrase(s)", sum(found))
    return result
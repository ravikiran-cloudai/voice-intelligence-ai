import re

# (label, pattern). Order matters: card numbers are checked before phone numbers,
# so a 16-digit card isn't half-replaced as a phone.
PII_PATTERNS = [
    ("EMAIL", r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"),
    ("CARD", r"\b(?:\d[ -]?){12,15}\d\b"),
    ("IP", r"\b(?:\d{1,3}\.){3}\d{1,3}\b"),
    ("PHONE", r"(?<!\w)(?:\+\d{1,3}[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}(?!\w)"),
    ("PHONE", r"(?<![\w.])\+?\d{10,12}(?![\w.])"),
]


def redact_text(text: str) -> str:
    """Replace emails, card numbers, IP addresses and phone numbers with [LABEL]."""
    for label, pattern in PII_PATTERNS:
        text = re.sub(pattern, f"[{label}]", text)
    return text


def redact_data(data):
    """Redact every string inside a dict or list. Numbers (like start_ms) are left alone."""
    if isinstance(data, str):
        return redact_text(data)
    if isinstance(data, dict):
        return {key: redact_data(value) for key, value in data.items()}
    if isinstance(data, list):
        return [redact_data(item) for item in data]
    return data
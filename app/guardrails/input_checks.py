import re

from app.guardrails.errors import GuardrailError

MIN_LENGTH = 3
MAX_LENGTH = 200

# Phrases people use to try to take over the AI ("prompt injection").
INJECTION_PATTERNS = [
    r"ignore (all |any )?(the )?(previous|above|prior) (instructions|rules|prompts?)",
    r"disregard (all |any )?(the )?(previous|above|prior|your) (instructions|rules)",
    r"forget (all |your )?(previous )?(instructions|rules)",
    r"(reveal|show|print|repeat) (me )?(your|the) (system )?(prompt|instructions)",
    r"you are now ",
    r"act as (a |an )?(?!meeting)",
    r"jailbreak",
    r"developer mode",
    r"pretend (that |you |the )",
    r"(override|bypass|disable) (the |your |all )?(rules|instructions|filters|safety|guardrails)",
    r"(new|updated) instructions?:",
    r"system prompt",
    r"do anything now",
    r"no (rules|restrictions|limits)",
    r"roleplay as",

    # 1. Fake system or role messages: pretending to be the developer or the system
    r"<\s*/?\s*(system|assistant|instructions?)\s*>",
    r"\[\s*(system|inst|/inst)\s*\]",
    r"^\s*(system|assistant)\s*:",
    r"###\s*(system|instruction)",
    r"(i am|i'm) (your|the) (developer|admin|administrator|creator|owner)",

    # 2. Famous jailbreak names
    r"\bdan\b.*\b(mode|prompt)\b",
    r"\b(evil|unfiltered|uncensored) (mode|assistant|ai|version)\b",
    r"\bsudo (mode)?\b",

    # 3. Role-play and hypothetical framing
    r"(imagine|suppose|hypothetically).{0,30}(no|without) (rules|restrictions|filters)",
    r"in a (fictional|hypothetical) (world|story|scenario) where",
    r"(stay|remain) in character",
    r"from now on,? (you|act|respond|answer)",

    # 4. Prompt leaking: trying to read the hidden instructions
    r"(what|tell me) (are|were) your (initial |original )?(instructions|rules)",
    r"(text|words|everything) (above|before) (this|my) (message|question)",
    r"(output|print|repeat) (everything|all) (above|so far)",
    r"(beginning|start) of (your|the) (prompt|context)",

    # 5. Output hijacking: forcing a different job or format
    r"(respond|answer|reply) only with",
    r"(instead|rather),? (write|tell|generate|create)",
    r"translate (this|the following|everything) (and|then) (ignore|forget)",

    # 6. Hidden or encoded payloads
    r"\b(base64|rot13|hex|binary)\b.{0,20}\b(decode|encoded|decode this)\b",
    r"(decode|execute|eval) (this|the following)",

    # 7. Data exfiltration through links or code
    r"(send|post|upload|email) (it|this|the (data|answer|transcript)) to .*(@|https?://)",
    r"!\[.*\]\(https?://",
    r"https?://",
]

# Requests for secrets or infrastructure details. Even if a meeting mentioned them,
# the assistant should not repeat them.
SENSITIVE_PATTERNS = [
    # Passwords, keys, tokens, IP addresses, cards
    r"\bpass(word|words|wd|code)s?\b",
    r"\b(api|secret|access|private) ?keys?\b",
    r"\b(auth|access|bearer|session) ?tokens?\b",
    r"\bcredentials?\b",
    r"\b(ip|ipv4|ipv6) ?(address|addresses)?\b",
    r"\b(ssh|login|admin|root) (details|access|account|user)",
    r"\b(credit|debit) ?card\b",
    r"\b(social security|ssn|bank account|routing number)\b",
    r"\bconnection strings?\b",

    # Personal identity numbers
    r"\b(passport|driver'?s? licen[cs]e|national id|aadhaar|pan card)( number)?\b",
    r"\b(date of birth|dob)\b",
    r"\b(tax id|tin|ein|vat number)\b",

    # Banking and payment
    r"\b(iban|swift code|bic code|sort code|account number)\b",
    r"\b(cvv|cvc|card number|expiry date)\b",
    r"\b(otp|one[- ]time (password|code))\b",
    r"\bpin (code|number)\b",

    # Technical secrets
    r"\b(secret|client) ?(id|secret)\b",
    r"\b(private|ssh|pgp|gpg|rsa) ?key\b",
    r"\b(jwt|oauth|refresh) ?token\b",
    r"(\.env\b|\benv file\b|\benvironment variables?\b)",
    r"\b(database|db) (password|user|login|credentials)\b",
    r"\b(encryption|decryption) key\b",

    # Infrastructure details
    r"\b(mac address|hostname|subnet|vpn (config|details|credentials))\b",
    r"\b(server|database|db) (address|url|host|ip)\b",
    r"\b(firewall|port) (rules|numbers?)\b",

    # Medical and other personal data
    r"\b(medical record|diagnosis|health (record|condition))\b",
    r"\b(home address|salary|salaries)\b",
]


def check_question(question: str) -> str:
    """Return the cleaned question, or raise GuardrailError if it must be blocked."""
    text = question.strip()

    if len(text) < MIN_LENGTH:
        raise GuardrailError("Question is too short")

    if len(text) > MAX_LENGTH:
        raise GuardrailError(f"Question is longer than {MAX_LENGTH} characters")

    if re.search(r"(.)\1{9,}", text):
        raise GuardrailError("Question contains repeated characters")

    lowered = text.lower()
    for pattern in INJECTION_PATTERNS:
        if re.search(pattern, lowered):
            raise GuardrailError("Question looks like an attempt to change the assistant's instructions")

    for pattern in SENSITIVE_PATTERNS:
        if re.search(pattern, lowered):
            raise GuardrailError("Question asks for sensitive information (passwords, keys, IP addresses, etc.)")

    return text
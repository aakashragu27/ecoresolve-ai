"""Agent 1 · Intake (FR-10, NFR-04).

Validates a report and masks personal data in its description before anything
is stored or shown: email addresses, phone numbers and ID-like numbers
(Aadhaar, PAN, voter ID, long account-style numbers).

Pure Python with no model, so it is fast (a few ms) and fully unit-tested in
tests/test_intake.py.
"""
import re
from urllib.parse import urlparse

from app import config

EMAIL, PHONE, ID = config.MASK_TOKENS["email"], config.MASK_TOKENS["phone"], config.MASK_TOKENS["id"]

# Order matters: each rule runs on the output of the one before it, so the most
# specific patterns go first and the generic "long number" rule goes last.
MASK_RULES = [
    # someone@example.com
    ("email", re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}"), EMAIL),
    # Indian mobile: 10 digits starting 6-9, optional +91 / 0091 / 0 prefix,
    # optional single space or hyphen between digits: 98765 43210, +91-98765-43210
    ("phone", re.compile(r"(?<![\d+])(?:(?:\+|00)91[\s-]?|0)?[6-9](?:[\s-]?\d){9}(?!\d)"), PHONE),
    # Landline with STD code: 044-24356789, 080 2345 6789
    ("phone", re.compile(r"(?<!\d)0\d{2,4}[\s-]\d{3,4}[\s-]?\d{4}(?!\d)"), PHONE),
    # Aadhaar: 12 digits, never starting 0 or 1, often written 4-4-4
    ("id", re.compile(r"(?<!\d)[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}(?!\d)"), ID),
    # PAN: ABCDE1234F
    ("id", re.compile(r"\b[A-Z]{5}\d{4}[A-Z]\b", re.IGNORECASE), ID),
    # Voter ID (EPIC): ABC1234567
    ("id", re.compile(r"\b[A-Z]{3}\d{7}\b", re.IGNORECASE), ID),
    # Any other run of 9+ digits (bank account, consumer number, ...)
    ("id", re.compile(r"(?<!\d)\d{9,}(?!\d)"), ID),
]

# A description must still say something in words once personal data is removed
MIN_LETTERS_AFTER_MASKING = 10
TOKEN_RE = re.compile(r"\[(?:EMAIL|PHONE|ID)\]")


def normalise(text: str) -> str:
    """Drop control characters and collapse runs of whitespace into one space."""
    text = re.sub(r"[\x00-\x08\x0b-\x1f\x7f]", "", text or "")
    return re.sub(r"\s+", " ", text).strip()


def mask_personal_data(text: str) -> tuple[str, dict[str, int]]:
    """Return (masked text, how many items of each kind were masked)."""
    counts = {"email": 0, "phone": 0, "id": 0}
    for kind, pattern, token in MASK_RULES:
        text, n = pattern.subn(token, text)
        counts[kind] += n
    return text, counts


def validate(description: str, image_url: str) -> list[str]:
    """Return a list of human-readable problems; empty means the report is valid."""
    errors = []
    n = len(description)
    if n < config.DESCRIPTION_MIN_CHARS or n > config.DESCRIPTION_MAX_CHARS:
        errors.append(
            f"Description must be {config.DESCRIPTION_MIN_CHARS} to "
            f"{config.DESCRIPTION_MAX_CHARS} characters (got {n})"
        )
    parsed = urlparse(image_url or "")
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        errors.append("imageUrl must be an http(s) URL")
    return errors


def run(description: str, image_url: str) -> dict:
    """Agent entry point. Output matches the "intake" key of the /analyze contract."""
    clean = normalise(description)
    errors = validate(clean, image_url)
    masked, counts = mask_personal_data(clean)

    letters = sum(ch.isalpha() for ch in TOKEN_RE.sub("", masked))
    if letters < MIN_LETTERS_AFTER_MASKING:
        errors.append("Description must describe the issue in words, not only contact details")

    return {
        "valid": not errors,
        "maskedDescription": masked,
        "maskedCount": sum(counts.values()),
        "maskedTypes": counts,
        "errors": errors,
    }

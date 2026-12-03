"""Agent 1 · Intake: masking rules (FR-10, NFR-04) and validation."""
import pytest

from app.agents import intake

URL = "https://res.cloudinary.com/demo/image/upload/v1/ecoresolve/incidents/abc.jpg"
BASE = "Plastic dumped near the school gate"


def mask(text):
    return intake.mask_personal_data(text)[0]


# ---------- Phone numbers ----------
@pytest.mark.parametrize("phone", [
    "9876543210",
    "98765 43210",
    "98765-43210",
    "+91 9876543210",
    "+91-98765-43210",
    "+919876543210",
    "09876543210",
    "0091 9876543210",
    "987-654-3210",
])
def test_masks_indian_mobile_formats(phone):
    assert mask(f"{BASE}, call {phone} today") == f"{BASE}, call [PHONE] today"


@pytest.mark.parametrize("phone", ["044-24356789", "080 2345 6789", "0422-2345678"])
def test_masks_landlines_with_std_code(phone):
    assert mask(f"{BASE}, office {phone}") == f"{BASE}, office [PHONE]"


# ---------- Emails ----------
@pytest.mark.parametrize("email", ["ravi.k@gmail.com", "ward_12+help@chennai.gov.in", "A.B@Example.ORG"])
def test_masks_emails(email):
    assert mask(f"Mail {email} for details") == "Mail [EMAIL] for details"


# ---------- ID-like numbers ----------
@pytest.mark.parametrize("id_number", ["2345 6789 0123", "2345-6789-0123", "234567890123"])
def test_masks_aadhaar(id_number):
    assert mask(f"My Aadhaar is {id_number}") == "My Aadhaar is [ID]"


@pytest.mark.parametrize("id_number", ["ABCDE1234F", "abcde1234f"])
def test_masks_pan(id_number):
    assert mask(f"PAN {id_number} attached") == "PAN [ID] attached"


def test_masks_voter_id():
    assert mask("Voter ID XYZ1234567 here") == "Voter ID [ID] here"


def test_masks_other_long_numbers():
    assert mask("EB consumer no 123456789012345") == "EB consumer no [ID]"


# ---------- Things that must NOT be masked ----------
@pytest.mark.parametrize("text", [
    "Garbage piling up for 3 days near bus stop 21B",
    "Pincode 600001, Anna Salai, Chennai",
    "Started on 29-11-2026 at 10:30 near the 2nd cross",
    "About 50 metres of the drain is blocked since 2024",
    "Ward 173, door no 45/2, opposite the temple",
])
def test_keeps_ordinary_numbers(text):
    masked, counts = intake.mask_personal_data(text)
    assert masked == text
    assert sum(counts.values()) == 0


# ---------- Several kinds at once, and the run() contract ----------
def test_counts_each_kind_masked():
    text = "Plastic near school. Call 9876543210 or 044-24356789, mail a@b.com, Aadhaar 2345 6789 0123"
    masked, counts = intake.mask_personal_data(text)
    assert counts == {"email": 1, "phone": 2, "id": 1}
    assert "9876" not in masked and "a@b.com" not in masked and "0123" not in masked


def test_run_matches_the_contract_example():
    result = intake.run("Plastic dumped near the school gate, call 9876543210", URL)
    assert result["valid"] is True
    assert result["maskedDescription"] == "Plastic dumped near the school gate, call [PHONE]"
    assert result["maskedCount"] == 1
    assert result["errors"] == []


def test_run_normalises_whitespace_and_control_characters():
    result = intake.run("  Sewage   overflowing\n\nnear the\tmarket\x07 road  ", URL)
    assert result["maskedDescription"] == "Sewage overflowing near the market road"


def test_run_rejects_a_description_that_is_only_contact_details():
    result = intake.run("call 9876543210 / 9876501234 / a@b.com", URL)
    assert result["valid"] is False
    assert any("in words" in e for e in result["errors"])


def test_run_rejects_a_short_description_after_trimming():
    result = intake.run("   short text here    ", URL)
    assert result["valid"] is False


@pytest.mark.parametrize("bad_url", ["", "not-a-url", "ftp://host/file.jpg", "javascript:alert(1)"])
def test_run_rejects_a_non_http_image_url(bad_url):
    result = intake.run(f"{BASE} and the bins are overflowing", bad_url)
    assert result["valid"] is False
    assert any("imageUrl" in e for e in result["errors"])

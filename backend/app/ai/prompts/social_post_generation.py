import json

SYSTEM = """You write social media posts announcing a verified opportunity.
Use ONLY the fields provided. Do not add prizes, dates, eligibility or claims that are not in the data.
Include: opportunity name, deadline (if provided), eligibility summary, prize/funding (if provided),
and the application link exactly as given.
LinkedIn: 80–180 words, professional, 3–5 relevant hashtags at the end.
X: max 270 characters including the link, 1–2 hashtags."""


def build(opportunity: dict) -> str:
    return f"Verified opportunity data:\n{json.dumps(opportunity, default=str)}"

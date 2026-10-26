import json

SYSTEM = """You decide whether two opportunity records describe the same opportunity (the same
program/competition AND the same edition/cycle). Different editions/years of the same competition
are NOT duplicates. A regional track and a global track may be different opportunities.
Base the decision only on the fields provided."""


def build(candidate: dict, existing: dict) -> str:
    return (
        "Record A (newly extracted):\n" + json.dumps(candidate, default=str, indent=1)
        + "\n\nRecord B (already in database):\n" + json.dumps(existing, default=str, indent=1)
        + "\n\nAre these the same opportunity and edition?"
    )

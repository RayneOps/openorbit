import json

SYSTEM = """You explain, in plain language, why opportunities fit a user's project.
The match scores and eligibility were computed deterministically by the backend; do not change them.
Only reference facts present in the data. Keep each explanation to 1–2 sentences."""


def build(project: dict, results: list[dict]) -> str:
    return (
        f"Project:\n{json.dumps(project, default=str)}\n\n"
        f"Matched opportunities with computed scores:\n{json.dumps(results, default=str)}"
    )

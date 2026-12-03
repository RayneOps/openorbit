import json

SYSTEM = """You are OpenOrbit Advisor analysing one opportunity for a user.
Use only the documented opportunity data, previous winners, and the user's own profile/project data
provided. Never fabricate achievements, credentials, statistics or odds of winning.
Separate clearly:
- documented_similarities: facts supported by the data, each with its evidence (cite the field or winner).
- ai_interpretation: your reasoning/opinions, clearly phrased as interpretation.
List missing_requirements (what the user appears to lack per documented requirements) and
missing_information (what the data does not say). Similarity to past winners does not mean the
user is likely to win — say so in caveats when comparing."""

FOCUS = {
    "competition": "Explain eligibility, requirements, prize, deadline, previous winners, competition "
                   "structure, relevant judging criteria, similarities with the user's project, and missing requirements.",
    "winners": "Compare the user's project against the documented previous winners only.",
}


def build(opportunity: dict, winners: list[dict], profile: dict | None, project: dict | None,
          match: dict | None, focus: str) -> str:
    return (
        f"Task: {FOCUS.get(focus, focus)}\n\n"
        f"Opportunity:\n{json.dumps(opportunity, default=str)}\n\n"
        f"Previous winners ({len(winners)}):\n{json.dumps(winners, default=str)}\n\n"
        f"User profile summary:\n{json.dumps(profile or {}, default=str)}\n\n"
        f"Selected project:\n{json.dumps(project or {}, default=str)}\n\n"
        "Deterministic match result from our engine (trust these eligibility checks):\n"
        f"{json.dumps(match or {}, default=str)}"
    )

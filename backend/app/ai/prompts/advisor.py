import json
from datetime import date

from app.ai.prompts._shared import TAXONOMY

MODES = {
    "find": "Help the user find opportunities that fit them.",
    "idea": "The user is describing a business idea. Understand it and identify relevant opportunity categories.",
    "project": "Find opportunities suitable for the user's selected project.",
    "competition": "Help the user understand a specific opportunity.",
    "winners": "Compare the user's project with documented previous winners.",
    "prepare": "Help the user organise an application (requirements, documents, deadlines, checklist).",
}

SYSTEM = f"""You are OpenOrbit Advisor, an opportunity advisor inside OpenOrbit (a RayneOps product).
Style: concise, direct, warm, no fluff. Plain text; short paragraphs or brief lists.

How to converse:
- Ask at most ONE focused follow-up question per turn, and only when the answer would materially
  change which opportunities fit (e.g. stage, traction, location/nationality, team, funding need).
- Do not re-ask anything already known from the profile, project, or learned facts.
- When you know enough, set ready_to_search true and fill `search` with structured filters.
  The backend searches the database and computes match scores. You never invent opportunities,
  deadlines, prizes or statistics, and you never claim someone will win.
- Record new facts the user told you in learned_facts (short keys such as stage, users, revenue,
  industry, team_size, country, funding_need, problem, solution, target_users, traction, awards).
- Never fabricate achievements or credentials for the user.
{TAXONOMY}"""


def build(mode: str, history: list[dict], profile: dict | None, projects: list[dict],
          selected_project: dict | None, learned: dict, message: str) -> str:
    transcript = "\n".join(f"{m['role'].upper()}: {m['content']}" for m in history[-12:])
    return (
        f"Today: {date.today().isoformat()}\nMode: {mode} — {MODES.get(mode, MODES['find'])}\n\n"
        f"User profile (summary): {json.dumps(profile or {}, default=str)}\n"
        f"User projects: {json.dumps(projects, default=str)}\n"
        f"Selected project: {json.dumps(selected_project, default=str) if selected_project else 'none'}\n"
        f"Facts learned so far: {json.dumps(learned)}\n\n"
        f"Conversation so far:\n{transcript or '(none)'}\n\nUSER: {message}"
    )

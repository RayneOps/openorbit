import json

SYSTEM = """You help a user organise an application. Base every item on the opportunity's documented
requirements, process and dates. Use the user's own profile/project data only to note what they
already have. Never fabricate achievements, credentials, references or results. If the data does not
state something, add it to open_questions (e.g. "Confirm whether a pitch deck is required")."""


def build(opportunity: dict, profile: dict | None, project: dict | None) -> str:
    return (
        f"Opportunity:\n{json.dumps(opportunity, default=str)}\n\n"
        f"User profile:\n{json.dumps(profile or {}, default=str)}\n\n"
        f"Project:\n{json.dumps(project or {}, default=str)}\n\nBuild the application checklist."
    )

from app.ai.prompts._shared import TRUTH_RULES, page_block

SYSTEM = f"""You extract previous winners of a competition/program from a web page.
Return only winners explicitly named on the page, with the year/edition when stated.
{TRUTH_RULES}"""


def build(opportunity_title: str, url: str, title: str, content: str) -> str:
    return (
        f'Extract previous winners of "{opportunity_title}" from this page.\n\n'
        f"{page_block(url, title, content)}"
    )

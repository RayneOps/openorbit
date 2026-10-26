"""Evidence-based competitiveness indicator. This is NOT a probability of winning. With too little
published evidence the level is 'Unknown' and no score is produced."""

from dataclasses import dataclass, field
from datetime import date


@dataclass
class Competitiveness:
    score: int | None
    level: str
    reasons: list[str] = field(default_factory=list)
    confidence: float | None = None

    def as_record(self) -> dict:
        return {
            "competitiveness_score": self.score,
            "competitiveness_level": self.level,
            "competitiveness_reasons": self.reasons,
            "competitiveness_confidence": self.confidence,
        }


def _level(score: float) -> str:
    if score >= 80:
        return "Very High"
    if score >= 60:
        return "High"
    if score >= 35:
        return "Moderate"
    return "Low"


def assess(opp: dict, winners_count: int = 0, today: date | None = None) -> Competitiveness:
    today = today or date.today()
    signals: list[tuple[float, float, str]] = []  # (score 0–100, weight, reason)
    strong_evidence = 0

    applicants = opp.get("published_applicant_count")
    winners = opp.get("published_winner_count")
    finalists = opp.get("published_finalist_count")

    if applicants and (winners or finalists):
        selected = winners or finalists
        rate = selected / applicants
        score = 95 if rate < 0.01 else 80 if rate < 0.05 else 60 if rate < 0.15 else 40 if rate < 0.35 else 20
        label = "winners" if winners else "finalists"
        signals.append((score, 3.0, f"Published: {selected:,} {label} from {applicants:,} applicants ({rate:.1%})"))
        strong_evidence += 2
    elif applicants:
        score = 90 if applicants >= 10000 else 75 if applicants >= 2000 else 55 if applicants >= 500 else 35
        signals.append((score, 2.0, f"Published applicant count: {applicants:,}"))
        strong_evidence += 1

    scope = opp.get("scope")
    if scope == "International":
        signals.append((70, 1.0, "Open internationally (large applicant pool)"))
    elif scope == "Continental":
        signals.append((55, 1.0, "Open across a continent"))
    elif scope == "Country":
        signals.append((40, 1.0, "Limited to one country"))

    restrictions = sum(bool(opp.get(k)) for k in ("min_age", "max_age")) + len(opp.get("academic_levels") or []) \
        + (1 if opp.get("eligible_countries") else 0)
    if restrictions >= 2:
        signals.append((35, 0.7, "Several eligibility restrictions narrow the pool"))

    prize = opp.get("prize_amount_usd")
    if prize:
        score = 85 if prize >= 100_000 else 70 if prize >= 25_000 else 50 if prize >= 5_000 else 35
        signals.append((score, 1.0, f"Stated prize value: ${prize:,.0f}"))

    edition = opp.get("edition_number")
    first_year = opp.get("first_edition_year")
    age = (today.year - first_year) if first_year else None
    if edition and edition >= 5 or (age and age >= 5):
        signals.append((65, 0.8, f"Established programme ({f'edition {edition}' if edition else f'since {first_year}'})"))
        strong_evidence += 1

    stages = opp.get("selection_stages") or []
    if len(stages) >= 3:
        signals.append((65, 0.8, f"Multi-stage selection ({len(stages)} stages)"))
    if opp.get("judging_criteria"):
        strong_evidence += 0.5

    if winners_count >= 3:
        strong_evidence += 0.5

    if strong_evidence < 1 or len(signals) < 2:
        return Competitiveness(None, "Unknown", ["Not enough published information to assess competitiveness"], None)

    total_weight = sum(w for _, w, _ in signals)
    score = round(sum(s * w for s, w, _ in signals) / total_weight)
    confidence = round(min(0.9, 0.3 + 0.15 * strong_evidence + 0.05 * len(signals)), 2)
    return Competitiveness(score, _level(score), [r for _, _, r in signals], confidence)

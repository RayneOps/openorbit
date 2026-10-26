from datetime import date

from app.matching.engine import age_on, match, rank, required_cgpa

TODAY = date(2027, 1, 10)

PROFILE = {
    "date_of_birth": "2004-05-01", "nationality": "Nigerian", "country": "Nigeria",
    "academic_level": "Undergraduate", "field_of_study": "Computer Engineering", "cgpa": 4.2, "cgpa_scale": 5.0,
    "skills": ["Python", "Machine Learning", "Cybersecurity"], "interests": "AI security and fintech fraud",
}
PROJECT = {"name": "Fraud Guard", "industry": ["Fintech"], "technologies": ["Machine Learning"], "stage": "MVP",
           "team_size": 3, "country": "Nigeria"}


def opp(**kw):
    base = {"id": "o1", "title": "Africa Fintech Startup Challenge", "type": "Startup Competitions",
            "scope": "Continental", "continent": "Africa", "deadline": "2027-02-20T23:59:59+00:00",
            "application_fee": 0, "industry": ["Fintech"], "technologies": ["AI"], "project_stage": ["MVP"],
            "eligible_countries": [], "eligible_continents": ["Africa"], "academic_levels": []}
    base.update(kw)
    return base


def test_age_on():
    assert age_on("2004-05-01", date(2027, 4, 30)) == 22
    assert age_on("2004-05-01", date(2027, 5, 1)) == 23
    assert age_on(None, TODAY) is None


def test_strong_project_match_is_eligible_and_high():
    r = match(PROFILE, opp(), PROJECT, today=TODAY)
    assert r.eligibility == "eligible"
    assert r.match_score >= 75
    assert any("Africa" in x for x in r.reasons)
    assert any("stage" in x.lower() for x in r.reasons)


def test_passed_deadline_is_not_eligible_and_capped():
    r = match(PROFILE, opp(deadline="2027-01-01T00:00:00+00:00"), PROJECT, today=TODAY)
    assert r.eligibility == "not_eligible" and r.match_score <= 25


def test_age_limit_blocks():
    r = match(PROFILE, opp(max_age=20), PROJECT, today=TODAY)
    assert r.eligibility == "not_eligible"
    assert any("Age" in w for w in r.warnings)


def test_missing_dob_is_reported_not_guessed():
    p = {**PROFILE, "date_of_birth": None}
    r = match(p, opp(max_age=30), PROJECT, today=TODAY)
    assert r.eligibility == "likely_eligible"
    assert any("Date of birth" in m for m in r.missing_information)


def test_country_restriction():
    assert match(PROFILE, opp(scope="Country", country="Kenya", eligible_countries=["Kenya"], eligible_continents=[]),
                 today=TODAY).eligibility == "not_eligible"
    assert match(PROFILE, opp(scope="Country", country="Nigeria", eligible_countries=["Nigeria"], eligible_continents=[]),
                 today=TODAY).eligibility == "eligible"


def test_academic_level_rules():
    assert match(PROFILE, opp(academic_levels=["PhD"]), today=TODAY).eligibility == "not_eligible"
    assert match(PROFILE, opp(academic_levels=["Undergraduate", "Postgraduate"]), today=TODAY).eligibility == "eligible"
    pg = {**PROFILE, "academic_level": "Postgraduate"}
    assert match(pg, opp(academic_levels=["Graduate"]), today=TODAY).eligibility == "eligible"


def test_cgpa_parsing_and_scaling():
    assert required_cgpa({"eligibility": ["Minimum CGPA of 3.5/5.0"]}) == (3.5, 5.0)
    ok = match(PROFILE, opp(eligibility=["Minimum CGPA of 3.5/5.0"]), today=TODAY)
    low = match({**PROFILE, "cgpa": 3.0}, opp(eligibility=["Minimum CGPA of 3.5/5.0"]), today=TODAY)
    assert ok.eligibility == "eligible" and low.eligibility == "not_eligible"


def test_stage_mismatch_warns_but_does_not_block():
    r = match(PROFILE, opp(project_stage=["Growth"]), PROJECT, today=TODAY)
    assert r.eligibility != "not_eligible"
    assert any("stage" in w.lower() for w in r.warnings)


def test_fee_warning_and_closing_soon_warning():
    r = match(PROFILE, opp(application_fee=50, currency="USD", deadline="2027-01-12T00:00:00+00:00"), today=TODAY)
    assert any("fee" in w.lower() for w in r.warnings)
    assert any("Closes in" in w for w in r.warnings)


def test_rank_filters_ineligible_and_sorts():
    opps = [opp(id="a", industry=["Healthtech"], technologies=[]), opp(id="b"),
            opp(id="c", deadline="2026-01-01T00:00:00+00:00")]
    ranked = rank(PROFILE, opps, PROJECT)
    ids = [o["id"] for o, _ in ranked]
    assert "c" not in ids and ids[0] == "b"


def test_empty_profile_still_returns_result_with_missing_info():
    r = match({}, opp(eligible_continents=["Africa"]), today=TODAY)
    assert r.eligibility == "unknown"
    assert r.missing_information

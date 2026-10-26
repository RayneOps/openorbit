from app.processing.dedup import best_match, compare, fingerprint, normalize_title


def opp(**kw):
    base = {"id": "e1", "title": "Global AI Hackathon 2027", "organizer": "Example Labs",
            "deadline": "2027-03-01T23:59:59+00:00", "canonical_url": "https://example.com/hack",
            "application_url": "https://example.com/hack/apply"}
    base.update(kw)
    base.setdefault("fingerprint", fingerprint(base["title"], base["organizer"], base["deadline"]))
    return base


def test_normalize_title_drops_site_suffix_and_noise():
    assert normalize_title("Call for Applications: Global AI Hackathon 2027 | Opportunity Desk Newsletter") == \
        "global ai hackathon 2027"


def test_same_canonical_url_is_exact_duplicate():
    r = compare(opp(id=None, title="Something else"), opp())
    assert r.kind == "exact" and "canonical" in r.reason


def test_same_application_url_is_exact_duplicate():
    r = compare(opp(id=None, canonical_url="https://aggregator.com/post"), opp())
    assert r.kind == "exact"


def test_same_fingerprint_is_exact_duplicate():
    cand = opp(id=None, canonical_url="https://other.com/x", application_url=None,
               title="Call for Applications: Global AI Hackathon 2027")
    cand["fingerprint"] = fingerprint(cand["title"], cand["organizer"], cand["deadline"])
    assert compare(cand, opp()).kind == "exact"


def test_repost_with_slightly_different_title_is_fuzzy_duplicate():
    cand = opp(id=None, canonical_url="https://aggregator.com/p", application_url=None,
               title="Global AI Hackathon 2027 for Students", fingerprint="x")
    assert compare(cand, opp()).kind in ("fuzzy", "exact")


def test_different_edition_is_not_duplicate():
    cand = opp(id=None, canonical_url="https://example.com/hack-2028", application_url=None,
               deadline="2028-03-01T23:59:59+00:00", fingerprint="x")
    assert compare(cand, opp()).kind == "none"


def test_different_organizer_reduces_similarity():
    cand = opp(id=None, canonical_url="https://z.com", application_url=None, organizer="Totally Different Org",
               title="AI Hackathon", fingerprint="x")
    assert compare(cand, opp()).kind in ("none", "ambiguous")


def test_unrelated_is_not_duplicate():
    cand = opp(id=None, canonical_url="https://z.com", application_url=None, title="Women in Engineering Scholarship",
               organizer="Foundation X", fingerprint="x")
    assert compare(cand, opp()).kind == "none"


def test_best_match_prefers_exact():
    existing = [opp(id="a", canonical_url="https://a.com", application_url=None, fingerprint="1",
                    title="Global AI Hackathon 2027 edition"), opp(id="b")]
    r = best_match(opp(id=None), existing)
    assert r.kind == "exact" and r.match_id == "b"

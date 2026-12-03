"""Structured search, saved searches and filter semantics against the reconciled schema."""

import pytest

from app.search.executor import SpecFilterError, db_search
from app.search.spec import SearchSpec

from .conftest import ADMIN, USER_A, USER_B, hdr, insert_opportunity

pytestmark = pytest.mark.db


async def test_db_search_selects_only_real_columns_and_excludes_unpublished():
    pub = insert_opportunity(title="Open grant")
    insert_opportunity(title="Hidden grant", status="needs_review")
    rows = await db_search(SearchSpec(), USER_A)
    assert [r["id"] for r in rows] == [pub]
    assert "nationality_requirement" in rows[0]


async def test_nationality_and_residency_filters():
    ng = insert_opportunity(title="Nigeria only", scope="Country", country="Nigeria", eligible_countries=["Nigeria"])
    intl = insert_opportunity(title="Worldwide", scope="International")
    insert_opportunity(title="Kenya only", scope="Country", country="Kenya", eligible_countries=["Kenya"])
    africa = insert_opportunity(title="Africa", scope="Continental", continent="Africa",
                                eligible_continents=["Africa"])
    ids = {r["id"] for r in await db_search(SearchSpec(nationality=["Nigeria"]), USER_A)}
    assert {ng, intl, africa} <= ids
    assert all(r["title"] != "Kenya only" for r in await db_search(SearchSpec(residency=["Nigeria"]), USER_A))


async def test_academic_level_keeps_unrestricted_and_overlapping():
    phd = insert_opportunity(title="PhD", academic_levels=["PhD"])
    any_level = insert_opportunity(title="Any level")
    insert_opportunity(title="High school", academic_levels=["High school"])
    ids = {r["id"] for r in await db_search(SearchSpec(academic_levels=["PhD", "Postgraduate"]), USER_A)}
    assert ids == {phd, any_level}


async def test_startup_stage_uses_array_overlap():
    mvp = insert_opportunity(title="MVP stage", type="Accelerators", project_stage=["MVP", "Early traction"])
    open_ = insert_opportunity(title="Any stage", type="Accelerators")
    insert_opportunity(title="Growth", type="Accelerators", project_stage=["Growth"])
    ids = {r["id"] for r in await db_search(SearchSpec(startup_stage=["MVP"]), USER_A)}
    assert ids == {mvp, open_}


async def test_combined_or_groups_are_anded():
    hit = insert_opportunity(title="Young PhD", academic_levels=["PhD"], max_age=30)
    insert_opportunity(title="Old PhD", academic_levels=["PhD"], max_age=20)
    ids = {r["id"] for r in await db_search(SearchSpec(academic_levels=["PhD"], min_age=25), USER_A)}
    assert ids == {hit}


async def test_invalid_filter_values_are_rejected():
    with pytest.raises(SpecFilterError):
        await db_search(SearchSpec(countries=["Nigeria),status.eq.rejected"]), USER_A)
    with pytest.raises(SpecFilterError):
        await db_search(SearchSpec(deadline_after="not-a-date"), USER_A)


async def test_search_api_saved_search_roundtrip_and_isolation(api):
    insert_opportunity(title="Climate grant", short_description="climate")
    r = await api.post("/api/search", headers=hdr(USER_A),
                       json={"spec": {"keywords": ["climate"]}, "save_as": "Climate"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["mode"] == "db" and body["count"] == 1 and body["saved_id"]

    mine = (await api.get("/api/search/saved", headers=hdr(USER_A))).json()["saved_searches"]
    assert mine[0]["search_spec"]["keywords"] == ["climate"] and mine[0]["spec"] == mine[0]["search_spec"]
    assert mine[0]["result_count"] == 1
    assert (await api.get("/api/search/saved", headers=hdr(USER_B))).json()["saved_searches"] == []

    sid = body["saved_id"]
    assert (await api.delete(f"/api/search/saved/{sid}", headers=hdr(USER_B))).status_code == 404
    m = await api.post(f"/api/search/saved/{sid}/monitor", headers=hdr(USER_A), json={"frequency": "weekly"})
    assert m.status_code == 201 and m.json()["monitor"]["frequency"] == "weekly"
    again = await api.post(f"/api/search/saved/{sid}/monitor", headers=hdr(USER_A), json={"frequency": "weekly"})
    assert again.json().get("existing") is True
    assert (await api.post(f"/api/search/saved/{sid}/monitor", headers=hdr(USER_B))).status_code == 404


async def test_search_api_rejects_invalid_spec(api):
    r = await api.post("/api/search", headers=hdr(USER_A), json={"spec": {"min_age": 40, "max_age": 20}})
    assert r.status_code == 422
    r = await api.post("/api/search", headers=hdr(USER_A), json={"spec": {"countries": ["a(b"]}})
    assert r.status_code == 422
    r = await api.post("/api/search", headers=hdr(USER_A), json={})
    assert r.status_code == 400


async def test_search_api_rejects_foreign_workspace(api):
    from .conftest import sql

    ws_b = sql(f"select id from public.workspaces where owner_id='{USER_B}' and is_default")
    r = await api.post("/api/search", headers=hdr(USER_A), json={"spec": {}, "workspace_id": ws_b})
    assert r.status_code == 404


async def test_match_batch_hides_unpublished_from_members(api):
    pub = insert_opportunity(title="Pub")
    hidden = insert_opportunity(title="Hidden", status="needs_review")
    r = await api.post("/api/match/batch", headers=hdr(USER_A), json={"opportunity_ids": [pub, hidden]})
    assert set(r.json()["matches"]) == {pub}
    r = await api.post("/api/match/batch", headers=hdr(ADMIN), json={"opportunity_ids": [pub, hidden]})
    assert set(r.json()["matches"]) == {pub, hidden}


async def test_parse_route_is_single_and_legacy_compatible(api):
    r = await api.post("/api/search/parse", headers=hdr(USER_A), json={"q": "free hackathons in Africa"})
    assert r.status_code == 200 and "filters" in r.json()  # rules fallback (no Gemini key)
    r = await api.post("/api/search/plan", headers=hdr(USER_A), json={"query": "free hackathons in Africa"})
    assert r.status_code == 200 and "spec" in r.json()

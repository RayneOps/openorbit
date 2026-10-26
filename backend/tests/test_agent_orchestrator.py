"""Tests for agent orchestrator intent detection and agent selection."""

import pytest

from app.agents.orchestrator import _agents_for_intent, _detect_intent


def test_detect_intent_live_search():
    metadata = {"origin": "live_search", "spec": {}}
    assert _detect_intent("search for opportunities", metadata) == "discovery"


def test_detect_intent_discovery_keywords():
    metadata = {}
    assert _detect_intent("find new scholarships for Nigerian students", metadata) == "discovery"
    assert _detect_intent("discover opportunities in AI", metadata) == "discovery"
    assert _detect_intent("search for fellowships closing this month", metadata) == "discovery"


def test_detect_intent_eligibility():
    metadata = {}
    assert _detect_intent("check if I'm eligible for YALI fellowship", metadata) == "eligibility"
    assert _detect_intent("do I qualify for this grant?", metadata) == "eligibility"


def test_detect_intent_application():
    metadata = {}
    assert _detect_intent("write my application essay for the Gates Fellowship", metadata) == "application"
    assert _detect_intent("draft answers to the application questions", metadata) == "application"


def test_detect_intent_research():
    metadata = {}
    assert _detect_intent("show me past winners of the Chevening scholarship", metadata) == "research"
    assert _detect_intent("who are the previous winners of YALI?", metadata) == "research"


def test_detect_intent_general_fallback():
    metadata = {}
    assert _detect_intent("explain what a fellowship is", metadata) == "general"
    assert _detect_intent("what is the difference between a grant and a scholarship", metadata) == "general"


def test_agents_for_discovery():
    agents = _agents_for_intent("discovery")
    assert "Chief Orchestrator" in agents
    assert "Discovery Agent" in agents
    assert "Search Planner" in agents
    assert "Crawling Agent" in agents


def test_agents_for_eligibility():
    agents = _agents_for_intent("eligibility")
    assert "Chief Orchestrator" in agents
    assert "Eligibility Agent" in agents


def test_agents_for_application():
    agents = _agents_for_intent("application")
    assert "Chief Orchestrator" in agents
    assert "Application Writer Agent" in agents


def test_agents_for_general():
    agents = _agents_for_intent("general")
    assert "Chief Orchestrator" in agents
    # general should only have the orchestrator
    assert len(agents) == 1


def test_all_intents_include_orchestrator():
    for intent in ("discovery", "eligibility", "research", "application", "general"):
        agents = _agents_for_intent(intent)
        assert "Chief Orchestrator" in agents, f"Chief Orchestrator missing for {intent}"

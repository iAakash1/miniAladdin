"""Searching every stock the paper broker will trade.

The ticket used to look names up in the few dozen securities this product
ranks. Trading is not limited to those, so the list is the broker's own. These
pin what keeps that list honest: only tradable names are offered, an empty
answer is a failure and not a market, ranking puts the right company first,
and the list survives the broker having a bad hour without inventing one.
"""

from __future__ import annotations

import os
from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient

import api.index as api
from src.broker.alpaca_paper import PAPER_HOST, AlpacaPaper, BrokerUnavailable
from src.services import clerk_auth, paper_access, paper_assets


def _row(symbol, name, **kw):
    base = {"symbol": symbol, "name": name, "status": "active", "tradable": True,
            "exchange": "NASDAQ", "fractionable": True}
    base.update(kw)
    return base


UNIVERSE = [
    _row("AAPL", "Apple Inc. Common Stock"),
    _row("APLE", "Apple Hospitality REIT, Inc. Common Shares"),
    _row("AAP", "Advance Auto Parts, Inc. Common Stock", exchange="NYSE"),
    _row("AA", "Alcoa Corporation Common Stock", exchange="NYSE"),
    _row("AAL", "American Airlines Group Inc. Common Stock"),
    _row("MSFT", "Microsoft Corporation Common Stock"),
    _row("DEAD", "Delisted Holdings", status="inactive"),
    _row("HALT", "Halted Corp", tradable=False),
    _row("TSLA", "Tesla, Inc. Common Stock", fractionable=False),
]


@pytest.fixture(autouse=True)
def fresh_index():
    paper_assets.reset_for_testing()
    yield
    paper_assets.reset_for_testing()


def _symbols(found):
    return [a.symbol for a in found]


# ── what is offered ──────────────────────────────────────────────────────────

def test_only_active_tradable_assets_are_offered():
    index = paper_assets.build(UNIVERSE)
    offered = {a.symbol for a in index.assets}
    assert "DEAD" not in offered, "an inactive listing was offered"
    assert "HALT" not in offered, "an untradable listing was offered"
    assert {"AAPL", "MSFT", "TSLA"} <= offered


def test_the_share_class_suffix_is_dropped_from_the_name_but_not_the_company():
    index = paper_assets.build(UNIVERSE)
    names = {a.symbol: a.name for a in index.assets}
    assert names["AAPL"] == "Apple Inc."
    assert names["TSLA"] == "Tesla, Inc."
    # Only a trailing class is dropped; a different share type is left alone.
    assert names["APLE"] == "Apple Hospitality REIT, Inc. Common Shares"


def test_an_empty_listing_is_a_failure_not_an_empty_market():
    with pytest.raises(BrokerUnavailable):
        paper_assets.build([])
    with pytest.raises(BrokerUnavailable):
        paper_assets.build([_row("DEAD", "x", status="inactive")])


def test_malformed_rows_are_skipped_and_duplicates_collapse():
    index = paper_assets.build([
        "not a row", {"symbol": 5}, {"name": "no symbol"},
        _row("AAPL", "Apple Inc."), _row("aapl", "Apple again"),
        _row("WAYTOOLONGSYMBOL", "Too long"),
    ])
    assert _symbols(index.assets) == ["AAPL"]


# ── ranking ──────────────────────────────────────────────────────────────────

def test_an_exact_ticker_beats_a_prefix_beats_a_name():
    index = paper_assets.build(UNIVERSE)
    found = paper_assets.search(index, "aa")
    assert _symbols(found)[0] == "AA", "the exact ticker is not first"
    assert set(_symbols(found)[1:4]) == {"AAL", "AAP", "AAPL"}


def test_a_company_name_finds_the_company_before_its_namesakes():
    index = paper_assets.build(UNIVERSE)
    found = paper_assets.search(index, "apple")
    assert _symbols(found)[:2] == ["AAPL", "APLE"], "the shorter, plainer name should lead"


def test_a_name_fragment_matches_inside_a_name():
    index = paper_assets.build(UNIVERSE)
    assert "MSFT" in _symbols(paper_assets.search(index, "crosoft"))


def test_names_the_product_ranks_come_first_within_a_tier():
    index = paper_assets.build(UNIVERSE)
    plain = _symbols(paper_assets.search(index, "aa"))
    boosted = _symbols(paper_assets.search(index, "aa", preferred=frozenset({"AAP"})))
    assert plain.index("AAP") > boosted.index("AAP")
    # The boost never outranks a better tier: the exact ticker stays first.
    assert boosted[0] == "AA"


def test_the_limit_is_honoured_and_blank_queries_find_nothing():
    index = paper_assets.build(UNIVERSE)
    assert len(paper_assets.search(index, "a", limit=2)) == 2
    assert paper_assets.search(index, "   ") == []
    assert paper_assets.search(index, "zzzzzz") == []


def test_fractionability_is_carried_through():
    index = paper_assets.build(UNIVERSE)
    by = {a.symbol: a for a in index.assets}
    assert by["AAPL"].fractionable is True
    assert by["TSLA"].fractionable is False


# ── freshness ────────────────────────────────────────────────────────────────

def test_a_fresh_index_is_reused_without_asking_the_broker_again():
    fetch = MagicMock(return_value=UNIVERSE)
    first = paper_assets.ensure(fetch, now=1000.0)
    second = paper_assets.ensure(fetch, now=1000.0 + paper_assets.TTL_SECONDS - 1)
    assert fetch.call_count == 1
    assert first is second


def test_an_old_index_is_refetched():
    fetch = MagicMock(return_value=UNIVERSE)
    paper_assets.ensure(fetch, now=1000.0)
    paper_assets.ensure(fetch, now=1000.0 + paper_assets.TTL_SECONDS + 1)
    assert fetch.call_count == 2


def test_a_failed_refresh_serves_the_old_list_and_says_it_is_stale():
    paper_assets.ensure(MagicMock(return_value=UNIVERSE), now=1000.0)
    failing = MagicMock(side_effect=BrokerUnavailable("down"))
    later = 1000.0 + paper_assets.TTL_SECONDS + 5
    served = paper_assets.ensure(failing, now=later)
    assert served.stale is True
    assert "AAPL" in _symbols(served.assets)


def test_a_list_too_old_to_trust_is_not_served():
    paper_assets.ensure(MagicMock(return_value=UNIVERSE), now=1000.0)
    failing = MagicMock(side_effect=BrokerUnavailable("down"))
    with pytest.raises(BrokerUnavailable):
        paper_assets.ensure(failing, now=1000.0 + paper_assets.STALE_GRACE_SECONDS + 5)


def test_with_no_list_at_all_the_failure_is_reported():
    with pytest.raises(BrokerUnavailable):
        paper_assets.ensure(MagicMock(side_effect=BrokerUnavailable("down")), now=1.0)


# ── the broker client ────────────────────────────────────────────────────────

def test_the_asset_list_and_clock_only_ever_reach_the_paper_host():
    os.environ["APCA_API_KEY_ID"], os.environ["APCA_API_SECRET_KEY"] = "PKTEST", "secret"
    try:
        session = MagicMock()
        response = MagicMock(status_code=200, content=b"[]")
        response.json.return_value = []
        session.request.return_value = response
        client = AlpacaPaper(session=session)
        client.assets()
        client.clock()
    finally:
        os.environ.pop("APCA_API_KEY_ID", None)
        os.environ.pop("APCA_API_SECRET_KEY", None)
    urls = [call.args[1] for call in session.request.call_args_list]
    assert urls == [f"{PAPER_HOST}/v2/assets", f"{PAPER_HOST}/v2/clock"]
    asset_call = session.request.call_args_list[0]
    assert asset_call.kwargs["params"] == {"status": "active", "asset_class": "us_equity"}
    assert asset_call.kwargs["timeout"] == AlpacaPaper.ASSET_LIST_TIMEOUT_SECONDS
    assert session.request.call_args_list[1].kwargs["timeout"] == AlpacaPaper.TIMEOUT_SECONDS


# ── the routes ───────────────────────────────────────────────────────────────

OWNER = "user_owner_1"


@pytest.fixture
def client():
    return TestClient(api.app)


def _operator():
    return (
        patch.object(clerk_auth, "is_configured", return_value=True),
        patch.dict(os.environ, {paper_access.OWNERS_ENV: OWNER}, clear=False),
        patch.object(clerk_auth, "verify_token", return_value=OWNER),
    )


def test_the_search_route_returns_matches_with_their_provenance(client):
    p1, p2, p3 = _operator()
    broker = MagicMock()
    broker.assets.return_value = UNIVERSE
    with p1, p2, p3, patch.object(api, "_paper_client", return_value=broker):
        r = client.get("/api/paper/assets/search", params={"q": "apple", "limit": 3})
    assert r.status_code == 200
    body = r.json()
    assert [m["symbol"] for m in body["results"]][:1] == ["AAPL"]
    assert body["results"][0]["name"] == "Apple Inc."
    assert body["indexed"] == 7  # the nine listings minus the two untradable
    assert body["source"] == "alpaca paper" and body["environment"] == "paper"
    assert body["stale"] is False


def test_the_search_route_says_so_when_the_broker_cannot_list(client):
    p1, p2, p3 = _operator()
    broker = MagicMock()
    broker.assets.side_effect = BrokerUnavailable("the broker did not respond")
    with p1, p2, p3, patch.object(api, "_paper_client", return_value=broker):
        r = client.get("/api/paper/assets/search", params={"q": "apple"})
    assert r.status_code == 502


def test_the_search_route_needs_a_query(client):
    p1, p2, p3 = _operator()
    with p1, p2, p3, patch.object(api, "_paper_client", return_value=MagicMock()):
        assert client.get("/api/paper/assets/search").status_code == 422
        assert client.get("/api/paper/assets/search", params={"q": ""}).status_code == 422


def test_the_clock_route_reports_only_what_the_broker_said(client):
    p1, p2, p3 = _operator()
    broker = MagicMock()
    broker.clock.return_value = {
        "timestamp": "2026-12-04T11:00:00-05:00", "is_open": False,
        "next_open": "2026-12-04T09:30:00-05:00", "next_close": "2026-12-04T16:00:00-05:00",
        "unexpected": "dropped",
    }
    with p1, p2, p3, patch.object(api, "_paper_client", return_value=broker):
        body = client.get("/api/paper/clock").json()
    assert body["is_open"] is False
    assert body["next_open"] == "2026-12-04T09:30:00-05:00"
    assert "unexpected" not in body


def test_a_clock_the_broker_garbled_is_unknown_not_closed(client):
    p1, p2, p3 = _operator()
    broker = MagicMock()
    broker.clock.return_value = {"is_open": "yes", "next_open": 5}
    with p1, p2, p3, patch.object(api, "_paper_client", return_value=broker):
        body = client.get("/api/paper/clock").json()
    assert body["is_open"] is None, "a value that is not a boolean was read as an answer"
    assert body["next_open"] is None

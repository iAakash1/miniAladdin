"""Marketaux normalization and truthful provider state without a live API call."""

from unittest.mock import Mock

from src.providers.vendors.news_vendors import MarketauxVendor


def test_marketaux_maps_only_symbol_sentiment(monkeypatch):
    monkeypatch.setenv("MARKETAUX_API_KEY", "test-token-placeholder")
    response = Mock()
    response.status_code = 200
    response.json.return_value = {"data": [{
        "title": "Company announces results",
        "source": "Example Publisher",
        "url": "https://example.org/article",
        "published_at": "2026-09-28T09:00:00Z",
        "description": "Reported results.",
        "image_url": "https://example.org/image.jpg",
        "entities": [
            {"symbol": "MSFT", "sentiment_score": -0.8},
            {"symbol": "AAPL", "sentiment_score": 0.35},
        ],
    }]}
    session = Mock()
    session.headers = {}
    session.request.return_value = response
    vendor = MarketauxVendor(session=session)

    assert vendor.health_snapshot()["health_state"] == "IDLE"
    item = vendor.get_news("aapl")[0]
    assert item.source == "Example Publisher"
    assert item.image_url == "https://example.org/image.jpg"
    assert item.sentiment_score == 0.35
    assert item.sentiment_source == "marketaux"
    assert item.tickers == ["MSFT", "AAPL"]
    assert session.request.call_args.kwargs["params"]["symbols"] == "AAPL"
    assert vendor.health_snapshot()["health_state"] == "HEALTHY"


def test_marketaux_does_not_assign_other_entity_sentiment(monkeypatch):
    monkeypatch.setenv("MARKETAUX_API_KEY", "test-token-placeholder")
    response = Mock()
    response.status_code = 200
    response.json.return_value = {"data": [{
        "title": "Sector update", "entities": [{"symbol": "MSFT", "sentiment_score": 0.8}],
    }]}
    session = Mock()
    session.headers = {}
    session.request.return_value = response

    item = MarketauxVendor(session=session).get_news("AAPL")[0]
    assert item.sentiment_score is None
    assert item.sentiment_source is None


# ── Two keys: the second is asked only when the first says its usage is spent ──

import pytest

from src.providers.base import FailureClass, VendorError


def _reply(status, body=None):
    response = Mock()
    response.status_code = status
    response.headers = {}
    response.json.return_value = body if body is not None else {}
    return response


def _articles(title="Company announces results"):
    return _reply(200, {"data": [{"title": title, "entities": []}]})


def _vendor(monkeypatch, replies, primary="primary-token-value", fallback="fallback-token-value"):
    monkeypatch.setenv("MARKETAUX_API_KEY", primary)
    if fallback is None:
        monkeypatch.delenv("MARKETAUX_API_KEY_FALLBACK", raising=False)
    else:
        monkeypatch.setenv("MARKETAUX_API_KEY_FALLBACK", fallback)
    session = Mock()
    session.headers = {}
    session.request.side_effect = list(replies)
    return MarketauxVendor(session=session), session


def _tokens(session):
    return [call.kwargs["params"]["api_token"] for call in session.request.call_args_list]


def test_spent_primary_key_falls_back_to_the_second_key(monkeypatch):
    vendor, session = _vendor(monkeypatch, [_reply(402), _articles()])
    items = vendor.get_news("AAPL")
    assert items and items[0].title == "Company announces results"
    assert _tokens(session) == ["primary-token-value", "fallback-token-value"]


def test_a_spent_key_is_left_alone_so_the_next_request_goes_straight_to_the_other(monkeypatch):
    vendor, session = _vendor(monkeypatch, [_reply(402), _articles("First"), _articles("Second")])
    vendor.get_news("AAPL")
    vendor.get_news("MSFT")
    # Request 1 spent a call finding out; request 2 did not ask the spent key again.
    assert _tokens(session) == ["primary-token-value", "fallback-token-value", "fallback-token-value"]


def test_a_rested_key_is_tried_again_after_its_rest(monkeypatch):
    vendor, session = _vendor(monkeypatch, [_reply(402), _articles("First"), _articles("Second")])
    vendor.get_news("AAPL")
    vendor._rested_until["primary"] = 0.0  # the rest has elapsed
    vendor.get_news("MSFT")
    assert _tokens(session)[-1] == "primary-token-value"


def test_without_a_fallback_key_a_spent_key_is_still_reported_as_failure(monkeypatch):
    vendor, session = _vendor(monkeypatch, [_reply(402)], fallback=None)
    with pytest.raises(VendorError) as caught:
        vendor.get_news("AAPL")
    assert caught.value.status_code == 402
    assert _tokens(session) == ["primary-token-value"]


def test_when_both_keys_are_spent_the_failure_is_reported_not_hidden(monkeypatch):
    vendor, session = _vendor(monkeypatch, [_reply(402), _reply(402)])
    with pytest.raises(VendorError) as caught:
        vendor.get_news("AAPL")
    assert caught.value.failure_class == FailureClass.NOT_ENTITLED.value
    assert len(_tokens(session)) == 2


def test_the_same_key_in_both_slots_is_not_asked_twice(monkeypatch):
    vendor, session = _vendor(monkeypatch, [_reply(402)], primary="same-token-value", fallback="same-token-value")
    with pytest.raises(VendorError):
        vendor.get_news("AAPL")
    assert _tokens(session) == ["same-token-value"]


def test_a_rejected_key_does_not_fall_back(monkeypatch):
    # 401 means the credential is wrong, which a second key cannot repair.
    vendor, session = _vendor(monkeypatch, [_reply(401)])
    with pytest.raises(VendorError) as caught:
        vendor.get_news("AAPL")
    assert caught.value.failure_class == FailureClass.AUTH_FAILURE.value
    assert _tokens(session) == ["primary-token-value"]


@pytest.mark.parametrize("status, failure_class, spent", [
    (402, FailureClass.NOT_ENTITLED, True),
    (429, FailureClass.RATE_LIMITED, True),
    (401, FailureClass.AUTH_FAILURE, False),
    (500, FailureClass.UPSTREAM, False),
    (None, FailureClass.LOCAL_LIMITER, False),  # the app's own throttle says nothing about the key
])
def test_only_a_status_the_vendor_sent_counts_as_spent(status, failure_class, spent):
    error = VendorError("x", failure_class=failure_class, status_code=status)
    assert MarketauxVendor._usage_spent(error) is spent

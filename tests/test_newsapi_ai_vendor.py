"""NewsAPI.ai (Event Registry): normalization, key handling and honest failure."""

from datetime import datetime, timedelta, timezone
from unittest.mock import Mock

import pytest

from src.providers.base import FailureClass, VendorError
from src.providers.vendors.news_vendors import NewsApiAiVendor

KEY = "test-ai-key-placeholder"


def _reply(body, status=200):
    response = Mock()
    response.status_code = status
    response.headers = {}
    response.json.return_value = body
    return response


def _vendor(monkeypatch, reply):
    monkeypatch.setenv("NEWSAPI_AI_KEY", KEY)
    session = Mock()
    session.headers = {}
    session.request.return_value = reply
    return NewsApiAiVendor(session=session), session


def _article(**over):
    base = {
        "title": "Apple unveils new chip",
        "body": "Apple said on Tuesday that its new processor is faster. " * 12,
        "url": "https://example.org/apple-chip",
        "dateTimePub": "2026-12-02T09:30:00Z",
        "dateTime": "2026-12-02T09:35:00Z",
        "source": {"uri": "example.org", "title": "Example Wire"},
        "authors": [{"name": "Sam Reporter"}],
        "image": "https://example.org/chip.jpg",
        "sentiment": 0.6,
    }
    base.update(over)
    return base


def test_articles_are_read_into_headlines(monkeypatch):
    vendor, _ = _vendor(monkeypatch, _reply({"articles": {"results": [_article()]}}))
    item = vendor.get_news("AAPL", "Apple Inc.")[0]
    assert item.title == "Apple unveils new chip"
    assert item.source == "Example Wire"
    assert item.url == "https://example.org/apple-chip"
    assert item.published_at == "2026-12-02T09:30:00Z"
    assert item.image_url == "https://example.org/chip.jpg"
    assert item.author == "Sam Reporter"
    assert len(item.summary) <= 280


def test_article_level_sentiment_is_not_passed_off_as_the_ticker_s(monkeypatch):
    # The score describes the article, not the company asked about.
    vendor, _ = _vendor(monkeypatch, _reply({"articles": {"results": [_article()]}}))
    item = vendor.get_news("AAPL", "Apple Inc.")[0]
    assert item.sentiment_score is None
    assert item.sentiment_source is None


def test_the_key_travels_in_the_body_and_never_in_the_url(monkeypatch):
    vendor, session = _vendor(monkeypatch, _reply({"articles": {"results": [_article()]}}))
    vendor.get_news("AAPL", "Apple Inc.")
    call = session.request.call_args
    assert call.args[0] == "POST"
    assert KEY not in call.args[1]
    assert not call.kwargs.get("params")
    assert call.kwargs["json"]["apiKey"] == KEY


def test_the_company_name_leads_and_a_corporate_suffix_is_dropped(monkeypatch):
    vendor, session = _vendor(monkeypatch, _reply({"articles": {"results": []}}))
    vendor.get_news("AAPL", "Apple Inc.")
    body = session.request.call_args.kwargs["json"]
    assert body["keyword"] == "Apple"
    # The name must be in the headline, and the story in business news.
    assert body["keywordLoc"] == "title"
    assert body["categoryUri"] == "news/Business"


@pytest.mark.parametrize("name, expected", [
    ("Microsoft Corporation", "Microsoft"),
    ("Exxon Mobil Corp", "Exxon Mobil"),
    ("Alphabet Inc.", "Alphabet"),
    ("Berkshire Hathaway", "Berkshire Hathaway"),
    ("", "T"),  # no name: the ticker alone
])
def test_search_terms(name, expected):
    assert NewsApiAiVendor._search_terms("T", name) == expected


def test_the_search_window_is_the_last_week_and_the_count_is_bounded(monkeypatch):
    vendor, session = _vendor(monkeypatch, _reply({"articles": {"results": []}}))
    week_ago = lambda: (datetime.now(timezone.utc) - timedelta(days=7)).strftime("%Y-%m-%d")  # noqa: E731
    before = week_ago()
    vendor.get_news("AAPL", "Apple", limit=500)
    after = week_ago()  # the call may straddle midnight
    body = session.request.call_args.kwargs["json"]
    assert body["dateStart"] in {before, after}
    assert body["articlesCount"] == 20
    assert body["articlesSortBy"] == "date"


def test_no_articles_is_no_news_not_a_failure(monkeypatch):
    vendor, _ = _vendor(monkeypatch, _reply({"articles": {"results": []}}))
    assert vendor.get_news("AAPL", "Apple") is None


def test_an_article_without_a_title_costs_only_that_article(monkeypatch):
    rows = [_article(title=""), _article(title="A second readable headline")]
    vendor, _ = _vendor(monkeypatch, _reply({"articles": {"results": rows}}))
    items = vendor.get_news("AAPL", "Apple")
    assert [i.title for i in items] == ["A second readable headline"]


def test_a_reply_where_nothing_is_readable_is_a_parse_failure_not_no_news(monkeypatch):
    rows = [_article(title=["not", "text"]), _article(title={"also": "not text"})]
    vendor, _ = _vendor(monkeypatch, _reply({"articles": {"results": rows}}))
    with pytest.raises(VendorError) as caught:
        vendor.get_news("AAPL", "Apple")
    assert caught.value.failure_class == FailureClass.PARSE.value


def test_an_error_envelope_with_http_200_is_a_failure_and_never_echoes_the_key(monkeypatch):
    vendor, _ = _vendor(monkeypatch, _reply({"error": "The API key is invalid or unauthorized"}))
    with pytest.raises(VendorError) as caught:
        vendor.get_news("AAPL", "Apple")
    assert caught.value.failure_class == FailureClass.AUTH_FAILURE.value
    assert KEY not in str(caught.value)


def test_a_vendor_refusal_for_spent_tokens_is_not_entitled(monkeypatch):
    vendor, _ = _vendor(monkeypatch, _reply({}, status=402))
    with pytest.raises(VendorError) as caught:
        vendor.get_news("AAPL", "Apple")
    assert caught.value.failure_class == FailureClass.NOT_ENTITLED.value


def test_a_blank_query_asks_nothing(monkeypatch):
    vendor, session = _vendor(monkeypatch, _reply({"articles": {"results": []}}))
    assert vendor.get_news("   ", "Apple") is None
    session.request.assert_not_called()


def test_it_is_a_standby_after_the_three_preferred_sources():
    from src.providers.providers import NewsProvider
    provider = NewsProvider.__new__(NewsProvider)
    provider.newsapi, provider.gnews, provider.marketaux = "a", "b", "c"
    provider.newsapi_ai, provider.yahoo_rss, provider.tavily = "d", "e", "f"
    provider.tiingo, provider.alpha_vantage = "g", "h"
    assert NewsProvider.vendors.fget(provider)[:4] == ["a", "b", "c", "d"]

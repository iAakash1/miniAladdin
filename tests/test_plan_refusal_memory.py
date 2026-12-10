"""An endpoint the plan leaves out is not asked again for a while; a per-symbol refusal is."""
from unittest.mock import MagicMock

import pytest

from src.providers import base
from src.providers.base import FailureClass, VendorError
from src.providers.vendors.market_vendors import FinnhubVendor, FMPVendor


def _response(status, body=None):
    r = MagicMock()
    r.status_code = status
    r.json.return_value = body if body is not None else {}
    r.text = ""
    r.headers = {}
    r.content = b"{}"
    return r


@pytest.fixture(autouse=True)
def _keys(monkeypatch):
    monkeypatch.setenv("FINNHUB_API_KEY", "a-test-key-value")
    monkeypatch.setenv("FMP_API_KEY", "a-test-key-value")


def _vendor(cls, *responses):
    session = MagicMock()
    session.headers = {}
    session.request.side_effect = list(responses)
    return cls(session=session), session


def test_finnhub_price_target_refusal_is_remembered():
    v, session = _vendor(FinnhubVendor, _response(403))
    with pytest.raises(VendorError) as first:
        v.get_analyst_targets("AAPL")
    assert first.value.failure_class == FailureClass.NOT_ENTITLED.value
    with pytest.raises(VendorError) as second:
        v.get_analyst_targets("MSFT")
    assert second.value.failure_class == FailureClass.NOT_ENTITLED.value
    assert session.request.call_count == 1, "the second symbol must not spend a request"


def test_the_refusal_expires(monkeypatch):
    v, session = _vendor(FinnhubVendor, _response(403), _response(200, {"targetMean": 210.0, "numberOfAnalysts": 30}))
    with pytest.raises(VendorError):
        v.get_analyst_targets("AAPL")
    now = base.time.monotonic()
    monkeypatch.setattr(base.time, "monotonic", lambda: now + v.PLAN_REFUSAL_SECONDS + 1)
    targets = v.get_analyst_targets("AAPL")
    assert targets is not None and targets.target_mean == 210.0
    assert session.request.call_count == 2


def test_other_operations_are_still_asked():
    v, session = _vendor(FinnhubVendor, _response(403), _response(429), _response(429), _response(429))
    with pytest.raises(VendorError):
        v.get_analyst_targets("AAPL")
    assert "price_target" in v._plan_refused_until
    assert set(v._plan_refused_until) == {"price_target"}


def test_fmp_refusals_stay_per_symbol():
    v, session = _vendor(FMPVendor, _response(402), _response(200, [{"price": 10.0}]))
    with pytest.raises(VendorError):
        v.get_price("PREMIUM")
    quote = v.get_price("AAPL")
    assert quote is not None and quote.price == 10.0
    assert session.request.call_count == 2
    assert v._plan_refused_until == {}

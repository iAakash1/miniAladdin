"""FMP statements are read from the /stable API with the symbol as a query parameter."""
from unittest.mock import MagicMock, patch

from src.services import fundamentals_data


INCOME = [
    {"date": "2026-09-26", "grossProfit": 200.0, "weightedAverageShsOut": 95.0},
    {"date": "2025-09-27", "grossProfit": 180.0, "weightedAverageShsOut": 100.0},
]
BALANCE = [
    {"date": "2026-09-26", "totalAssets": 1100.0},
    {"date": "2025-09-27", "totalAssets": 1000.0},
]


def _vendor(calls):
    vendor = MagicMock()
    vendor.healthy = True
    vendor.BASE = "https://financialmodelingprep.com/stable"
    vendor.api_key = "k"

    def get_json(url, params=None, operation="http", **_):
        calls.append((url, dict(params or {}), operation))
        return INCOME if url.endswith("/income-statement") else BALANCE

    vendor._get_json.side_effect = get_json
    return vendor


def test_statements_use_the_query_parameter_form():
    calls = []
    with patch.object(fundamentals_data.providers.fundamentals, "fmp", _vendor(calls)):
        out = fundamentals_data._from_fmp("AAPL")
    urls = [c[0] for c in calls]
    assert urls == [
        "https://financialmodelingprep.com/stable/income-statement",
        "https://financialmodelingprep.com/stable/balance-sheet-statement",
    ]
    assert all(c[1]["symbol"] == "AAPL" and c[1]["limit"] == 2 for c in calls)
    assert all("AAPL" not in url for url in urls), "the path form answers 404 on /stable"
    assert [c[2] for c in calls] == ["income_statement", "balance_sheet"]
    assert out is not None and out["source"] == "fmp"
    assert abs(out["gross_profit_over_assets"] - 200.0 / 1100.0) < 1e-12
    assert abs(out["net_issuance_yoy"] - (95.0 / 100.0 - 1.0)) < 1e-12
    assert abs(out["asset_growth_yoy"] - 0.1) < 1e-12


def test_an_unhealthy_vendor_is_not_asked():
    vendor = MagicMock()
    vendor.healthy = False
    with patch.object(fundamentals_data.providers.fundamentals, "fmp", vendor):
        assert fundamentals_data._from_fmp("AAPL") is None
    vendor._get_json.assert_not_called()

"""The provenance page shows each promotion gate's bar; it must match the registry.

The registry payload carries which gates a model missed, not the bars, so the
dashboard keeps its own copy in `dashboard/src/lib/provenance.ts`. This fails
when a threshold here changes and that copy does not.
"""

from __future__ import annotations

import re
from pathlib import Path

from src.quant.models.registry import CANDIDATE_THRESHOLDS, PRODUCTION_THRESHOLDS

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "dashboard" / "src" / "lib" / "provenance.ts"


def _expected(rule: dict) -> str:
    if "maximum" in rule:
        return f"≤ {rule['maximum']:g}"
    minimum = rule["minimum"]
    if minimum is True:
        return "Yes"
    if rule.get("absolute"):
        return f"|t| ≥ {minimum:g}"
    return f"≥ {minimum:g}"


def _shown() -> dict[str, str]:
    text = SOURCE.read_text(encoding="utf-8")
    block = text[text.index("export const GATE_BARS"):]
    block = block[: block.index("}")]
    return dict(re.findall(r"^\s*(\w+): '([^']*)',", block, flags=re.MULTILINE))


def test_every_gate_has_its_bar_on_the_page():
    shown = _shown()
    for name, rule in {**CANDIDATE_THRESHOLDS, **PRODUCTION_THRESHOLDS}.items():
        assert shown.get(name) == _expected(rule), (
            f"{name}: the page shows {shown.get(name)!r}, the registry requires {_expected(rule)!r}"
        )


def test_the_page_names_no_gate_the_registry_does_not_have():
    known = {**CANDIDATE_THRESHOLDS, **PRODUCTION_THRESHOLDS}
    assert set(_shown()) <= set(known)

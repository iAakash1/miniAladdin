"""
Price series validation at the provider boundary.

## Why this exists

`OHLCVBar.close` was typed `float` and nothing else. `float` happily accepts
`0.0`, `-1.0`, `nan` and `inf`, and the schema layer had **zero validators**,
so a vendor returning garbage handed it straight to 25 consumption sites
across the scoring engine, the panel builder, the dashboard and the backtest
service — every one of which assumes prices are positive and finite.

That is not a hypothetical. A zero close was observed crashing four of eleven
sector rows with `float division by zero` while the primary vendor was in
cooldown and the chain had fallen through to a weaker source.

The crash was the *lucky* outcome. A zero close inside a return calculation
produces a −100% return, and −100% is a perfectly plausible-looking number:
it flows into the momentum factors as real signal, into the score, into the
verdict, and — once the panel builds — gets recorded as point-in-time truth.
Silent corruption is far worse than a stack trace.

## The policy, and the evidence behind it

Measured across 1,879 bars from three vendors (polygon, twelvedata,
yfinance): zero non-positive closes, zero non-finite values, zero bars with
`high < low`, zero closes outside `[low, high]`. Real data is clean, which
means strict rules cost nothing on the happy path.

So the rules split by *certainty*, not by severity:

**Dropped** — cannot possibly be a real price, no interpretation salvages it:

  - `close` non-finite (`nan`, `inf`)
  - `close <= 0`
  - `high < low` (an impossible bar)
  - a row the adapter could not read at all (not an object, a date that is not
    a date, a close that is not a number). Counted here so that skipping one
    damaged row, rather than failing the whole batch, is still visible.

**Recorded, not dropped** — suspicious but legitimately produced by real
vendors:

  - `close` outside `[low, high]`. Vendors that return *adjusted* closes
    apply dividend and split adjustments to the close but not always to the
    intraday high and low, so an out-of-range close is a known artifact of
    adjustment, not evidence of corruption. Dropping these would discard
    good data to satisfy a rule that does not hold in practice.

Dropping is silent data loss, which this repository does not do quietly:
every drop is counted in `SeriesQuality` and carried on the series itself,
so a consumer can see that a "252-bar year" was really 249 bars and three
rejections.

## Retention

A series that loses more than `MIN_RETENTION` of its bars is not a series
with a few bad ticks — it is a vendor malfunctioning. `is_trustworthy` says
so, letting the fallback chain move on rather than scoring a fiction.
"""

from __future__ import annotations

import math
from typing import Any, Iterable, Sequence

from pydantic import BaseModel, Field

#: Below this fraction of surviving bars, the vendor is malfunctioning rather
#: than merely imperfect. 0.95 is deliberately strict: measured real vendors
#: drop *nothing*, so anything losing 1-in-20 bars is an outlier worth
#: falling through for.
MIN_RETENTION = 0.95


class SeriesQuality(BaseModel):
    """What validation found. Attached to every series, never discarded.

    Exists so that dropping a bar is *visible*. A consumer that silently
    receives 249 bars where the vendor sent 252 cannot tell the difference
    between a short year and a rejected one.
    """

    bars_received: int = 0
    bars_kept: int = 0
    dropped_non_finite: int = 0
    dropped_non_positive: int = 0
    dropped_impossible_range: int = 0
    #: Rows the adapter skipped because it could not read them. Set by the
    #: adapter before validation; folded into `bars_received` by the series.
    dropped_unreadable: int = 0
    #: Not dropped — see the module docstring on adjusted closes.
    suspicious_close_outside_range: int = 0

    @property
    def dropped(self) -> int:
        return (
            self.dropped_non_finite
            + self.dropped_non_positive
            + self.dropped_impossible_range
            + self.dropped_unreadable
        )

    @property
    def retention(self) -> float:
        """Fraction of received bars that survived. 1.0 for an empty series.

        Empty is not a validation failure — it is an absent series, which the
        callers above already handle. Reporting 0.0 retention would make
        `is_trustworthy` reject a vendor for having no data rather than for
        having bad data, and those need different responses.
        """
        if self.bars_received == 0:
            return 1.0
        return self.bars_kept / self.bars_received

    @property
    def is_clean(self) -> bool:
        return self.dropped == 0 and self.suspicious_close_outside_range == 0

    @property
    def is_trustworthy(self) -> bool:
        return self.retention >= MIN_RETENTION

    def summary(self) -> str:
        if self.is_clean:
            return f"{self.bars_kept} bars, clean"
        parts = []
        if self.dropped_non_finite:
            parts.append(f"{self.dropped_non_finite} non-finite")
        if self.dropped_non_positive:
            parts.append(f"{self.dropped_non_positive} non-positive")
        if self.dropped_impossible_range:
            parts.append(f"{self.dropped_impossible_range} high<low")
        if self.dropped_unreadable:
            parts.append(f"{self.dropped_unreadable} unreadable")
        if self.suspicious_close_outside_range:
            parts.append(f"{self.suspicious_close_outside_range} close outside range")
        return f"{self.bars_kept}/{self.bars_received} bars ({', '.join(parts)})"


def _is_finite(value: Any) -> bool:
    return isinstance(value, (int, float)) and math.isfinite(value)


def sanitize_bars(bars: Sequence[Any], unreadable: int = 0) -> tuple[list[Any], SeriesQuality]:
    """Drop impossible bars, count everything, keep the rest in order.

    Order is preserved because every consumer treats bar order as chronological
    and `bars[-1]` as "latest". Returns the surviving bars and what happened.
    `unreadable` is the number of rows the adapter had to skip before this
    point; they count as received, so retention reflects them.
    """
    quality = SeriesQuality(
        bars_received=len(bars) + unreadable, dropped_unreadable=unreadable,
    )
    kept: list[Any] = []

    for bar in bars:
        close = getattr(bar, "close", None)

        if not _is_finite(close):
            quality.dropped_non_finite += 1
            continue
        if close <= 0:
            quality.dropped_non_positive += 1
            continue

        low, high = getattr(bar, "low", None), getattr(bar, "high", None)
        if _is_finite(low) and _is_finite(high):
            if high < low:
                quality.dropped_impossible_range += 1
                continue
            # Recorded, not dropped: adjusted closes legitimately sit outside
            # the unadjusted intraday range.
            if not (low <= close <= high):
                quality.suspicious_close_outside_range += 1

        kept.append(bar)

    quality.bars_kept = len(kept)
    return kept, quality


def monthly_yoy(observations: list[tuple[str, float]], offset: int = 0) -> float | None:
    """Compare the same calendar month; missing months are never skipped."""
    from datetime import date

    if offset < 0 or len(observations) <= offset:
        return None
    try:
        current_date, current = observations[-1 - offset]
        period = date.fromisoformat(str(current_date)[:10])
        prior = next((value for stamp, value in observations
                      if str(stamp)[:7] == f"{period.year - 1:04d}-{period.month:02d}"), None)
        if not _is_finite(current) or prior is None or not _is_finite(prior) or prior <= 0:
            return None
        value = (current / prior - 1) * 100
        return round(value, 2) if math.isfinite(value) else None
    except (TypeError, ValueError):
        return None


#: How many months back the latest comparable reading may sit. Two covers a
#: month the agency never published; anything older is a feed that stopped,
#: and the freshness gate downstream refuses it on the date it is given.
MAX_YOY_LOOKBACK = 2


def latest_monthly_yoy(observations: list[tuple[str, float]]) -> tuple[float | None, int]:
    """The newest year-over-year that exists, and how many months back it sits.

    A month whose same month a year earlier was never published has no
    year-over-year, and `monthly_yoy` rightly says so rather than comparing
    against a neighbour. The month before it is a real comparison, so that one
    is used, and the offset is returned so a caller can date the reading by
    the month it describes rather than by the newest observation.

    Returns (None, 0) when no month within the lookback has a comparison.
    """
    for offset in range(MAX_YOY_LOOKBACK + 1):
        value = monthly_yoy(observations, offset)
        if value is not None:
            return value, offset
    return None, 0

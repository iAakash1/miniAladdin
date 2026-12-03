"""Every stock the paper broker will trade, searchable.

The ticket used to search only the securities this product ranks, which is a
few dozen names. That is the right list for research and the wrong one for
trading: the broker lists several thousand US stocks and an order for any of
them is a legitimate order. So the list the ticket searches is the broker's
own.

The list is large and changes slowly, so it is fetched once and held. Nothing
here decides what is tradable — an asset is in the index only because the
broker said it is active and tradable, and the order preview still asks the
broker about the specific symbol before anything is placed. If the broker
cannot be reached, a previously fetched list is served (and marked stale) for
a day rather than leaving the ticket with no way to find a symbol; with no list
at all, the failure is reported rather than papered over with an empty result.
"""

from __future__ import annotations

import re
import threading
import time
from datetime import datetime, timezone
from typing import Any, Callable, Iterable, NamedTuple, Optional

from src.broker.alpaca_paper import BrokerUnavailable

#: Listings change a few times a week. Six hours is generous and cheap.
TTL_SECONDS = 6 * 3600.0
#: How long a list that could not be refreshed may still be served.
STALE_GRACE_SECONDS = 24 * 3600.0

# "Apple Inc. Common Stock" is noise in a dropdown; the class is not.
_TRAILING_CLASS = re.compile(r"\s+(?:-\s+)?Common Stock$", re.IGNORECASE)


class Asset(NamedTuple):
    symbol: str
    name: str
    exchange: Optional[str]
    fractionable: bool
    #: Lower-cased once, so a search does no per-row string work beyond `in`.
    name_key: str
    word_starts: tuple[str, ...]


class Index(NamedTuple):
    assets: tuple[Asset, ...]
    built_at: float
    stale: bool = False


_build_lock = threading.Lock()
_index: Optional[Index] = None


def reset_for_testing() -> None:
    global _index
    with _build_lock:
        _index = None


def _clean_name(raw: Any, symbol: str) -> str:
    name = raw.strip() if isinstance(raw, str) else ""
    name = _TRAILING_CLASS.sub("", name).strip()
    return name or symbol


def build(rows: Iterable[dict[str, Any]], *, now: Optional[float] = None) -> Index:
    """The searchable form of the broker's asset list.

    Only active, tradable listings with a usable symbol are kept; the broker
    lists delisted and halted names too, and offering one that the preview
    would then refuse is a dead end the reader did nothing to deserve.
    """
    seen: set[str] = set()
    kept: list[Asset] = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        symbol = row.get("symbol")
        if not isinstance(symbol, str):
            continue
        symbol = symbol.strip().upper()
        if not symbol or len(symbol) > 10 or symbol in seen:
            continue
        if row.get("tradable") is not True or row.get("status", "active") != "active":
            continue
        seen.add(symbol)
        name = _clean_name(row.get("name"), symbol)
        key = name.lower()
        kept.append(Asset(
            symbol=symbol,
            name=name,
            exchange=row.get("exchange") if isinstance(row.get("exchange"), str) else None,
            fractionable=row.get("fractionable") is True,
            name_key=key,
            word_starts=tuple(w for w in re.split(r"[^a-z0-9]+", key) if w),
        ))
    if not kept:
        # An empty list is a failed read that happened to return 200, not a
        # market with nothing in it. Caching it would hide every symbol for
        # six hours.
        raise BrokerUnavailable("the broker listed no tradable assets")
    return Index(assets=tuple(kept), built_at=time.time() if now is None else now)


def ensure(fetch: Callable[[], list[dict[str, Any]]], *, now: Optional[float] = None) -> Index:
    """The current index, refreshed if it is old.

    One caller refreshes while the rest wait; everyone waiting then reads the
    result instead of fetching the same document again.
    """
    global _index
    clock = time.time() if now is None else now
    idx = _index
    if idx is not None and clock - idx.built_at < TTL_SECONDS:
        return idx
    with _build_lock:
        idx = _index
        if idx is not None and clock - idx.built_at < TTL_SECONDS:
            return idx
        try:
            fresh = build(fetch(), now=clock)
        except BrokerUnavailable:
            if idx is not None and clock - idx.built_at < STALE_GRACE_SECONDS:
                stale = idx._replace(stale=True)
                _index = stale
                return stale
            raise
        _index = fresh
        return fresh


def _tier(asset: Asset, q_symbol: str, q_name: str) -> Optional[int]:
    """How well an asset matches, or None for no match. Lower is better."""
    if asset.symbol == q_symbol:
        return 0
    if asset.symbol.startswith(q_symbol):
        return 1
    if q_name and any(w.startswith(q_name) for w in asset.word_starts):
        return 2
    if q_name and q_name in asset.name_key:
        return 3
    return None


def search(
    index: Index, query: str, *, limit: int = 8, preferred: frozenset[str] = frozenset(),
) -> list[Asset]:
    """Assets matching a ticker or a company name, best first.

    An exact ticker beats a ticker prefix, which beats a word of the company's
    name, which beats a fragment of it. Within a tier, names this product
    ranks come first (they are the ones a reader has most likely come to
    research), then the shorter name, then the ticker — so "apple" finds Apple
    Inc. before Apple Hospitality REIT.
    """
    text = (query or "").strip()
    if not text:
        return []
    q_symbol = text.upper()
    q_name = text.lower()
    scored: list[tuple[tuple[int, int, int, str], Asset]] = []
    for asset in index.assets:
        tier = _tier(asset, q_symbol, q_name)
        if tier is None:
            continue
        scored.append(((tier, 0 if asset.symbol in preferred else 1, len(asset.name), asset.symbol), asset))
    scored.sort(key=lambda pair: pair[0])
    return [asset for _, asset in scored[: max(1, min(limit, 25))]]


def as_of(index: Index) -> str:
    return datetime.fromtimestamp(index.built_at, tz=timezone.utc).isoformat()

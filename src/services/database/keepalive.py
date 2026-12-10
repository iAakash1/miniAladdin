"""Keep the Supabase project active.

Supabase's free plan pauses a project after about a week without requests, and
a paused project takes watchlists, history and profiles down with it until
someone restores it by hand. The backend always keeps one instance running, so
it reads one row once a day: enough to count as activity, too small to matter.

`PERSISTENCE_KEEPALIVE_HOURS` sets the interval (default 24); 0 turns it off.
"""

from __future__ import annotations

import logging
import os
import threading
from typing import Optional

from .database import get_client, is_configured

logger = logging.getLogger("omnisignal.db")

FIRST_TOUCH_SECONDS = 600.0
_thread: Optional[threading.Thread] = None
_stop = threading.Event()


def interval_hours() -> float:
    raw = os.getenv("PERSISTENCE_KEEPALIVE_HOURS", "24").strip()
    try:
        value = float(raw)
    except ValueError:
        return 24.0
    return value if value > 0 else 0.0


def touch() -> bool:
    """Read one profile id. True when the database answered."""
    client = get_client()
    if client is None:
        return False
    try:
        client.table("profiles").select("clerk_user_id").limit(1).execute()
    except Exception as exc:  # noqa: BLE001 — a missed touch is retried next interval
        logger.warning("event=persistence_keepalive ok=false error=%s", type(exc).__name__)
        return False
    logger.info("event=persistence_keepalive ok=true")
    return True


def _run(first: float, every: float) -> None:
    wait = first
    while not _stop.wait(wait):
        touch()
        wait = every


def start() -> bool:
    """Start the daily touch once per process. False when it is off or not needed."""
    global _thread
    hours = interval_hours()
    if not hours or not is_configured() or os.getenv("PYTEST_CURRENT_TEST"):
        return False
    if _thread is not None and _thread.is_alive():
        return True
    _stop.clear()
    _thread = threading.Thread(
        target=_run, args=(FIRST_TOUCH_SECONDS, hours * 3600.0),
        name="persistence-keepalive", daemon=True,
    )
    _thread.start()
    return True


def stop() -> None:
    _stop.set()

"""
Persistence REST API — watchlists, portfolio, analysis history, saved
reports, preferences, profile.

Every endpoint requires a verified Clerk session token and is scoped to that
user inside the repositories. When Supabase is not configured the endpoints
answer 503 — analysis itself never depends on this router.
"""

from __future__ import annotations

import logging
from typing import Any, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from pydantic import BaseModel, Field

from src import providers
from src.providers.parallel import map_concurrent
from src.services import database
from src.services import portfolio_intelligence
from src.services import authz
from src.services.clerk_auth import require_clerk_user, verify_token_claims
from src.services.database.repositories.preferences import DEFAULT_EXPERIENCE_MODE
from src.services.database.repositories import (
    AnalysisRepository,
    SessionsRepository,
    PortfolioRepository,
    PreferencesRepository,
    ProfilesRepository,
    WatchlistsRepository,
)

logger = logging.getLogger("omnisignal.persistence")

router = APIRouter(prefix="/api", tags=["persistence"])


def _store_unreachable(exc: BaseException) -> bool:
    """Whether a database fault means the store cannot be reached at all.

    A name that does not resolve, a refused or timed-out connection and a
    failed TLS handshake are all transport faults: the question was never
    answered, which is a different fact from the answer being "no". Anything
    else is not claimed to be an outage, because a bug dressed as one would be
    retried forever by a client told that trying again can work.
    """
    import httpx

    return isinstance(exc, (httpx.TransportError, OSError))


def _preferences_unavailable() -> HTTPException:
    return HTTPException(
        status_code=503,
        detail={
            "code": "PREFERENCES_UNAVAILABLE",
            "message": "Preference storage is unavailable, so your choice could not be saved. Nothing was changed.",
            "retryable": True,
        },
    )


def _client() -> Any:
    client = database.get_client()
    if client is None:
        raise HTTPException(
            status_code=503,
            detail="Persistence is not configured on this server — analysis still works.",
        )
    return client


# ── request bodies ───────────────────────────────────────────────────────────

class ProfileSyncBody(BaseModel):
    email: Optional[str] = None
    full_name: Optional[str] = None
    avatar_url: Optional[str] = None


class WatchlistCreateBody(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    tickers: list[str] = Field(default_factory=list, max_length=200)


class WatchlistPatchBody(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=40)
    is_default: Optional[bool] = None
    sort_key: Optional[str] = Field(default=None, max_length=20)


class OrderBody(BaseModel):
    order: list[str] = Field(min_length=1, max_length=200)


class TickerBody(BaseModel):
    ticker: str = Field(min_length=1, max_length=10)


class ItemPatchBody(BaseModel):
    note: Optional[str] = Field(default=None, max_length=500)
    clear_note: bool = False
    tags: Optional[list[str]] = Field(default=None, max_length=8)


class MoveBody(BaseModel):
    to_watchlist_id: str = Field(min_length=1, max_length=64)


class PositionCreateBody(BaseModel):
    ticker: str = Field(min_length=1, max_length=10)
    shares: float = Field(gt=0)
    average_price: float = Field(ge=0)


class PositionPatchBody(BaseModel):
    shares: Optional[float] = Field(default=None, gt=0)
    average_price: Optional[float] = Field(default=None, ge=0)


class SavedReportCreateBody(BaseModel):
    analysis_history_id: str
    custom_title: Optional[str] = Field(default=None, max_length=120)
    notes: Optional[str] = Field(default=None, max_length=4000)


class SavedReportPatchBody(BaseModel):
    custom_title: Optional[str] = Field(default=None, max_length=120)
    notes: Optional[str] = Field(default=None, max_length=4000)


class PreferencesPatchBody(BaseModel):
    theme: Optional[str] = None
    default_watchlist: Optional[str] = None
    default_analysis_horizon: Optional[str] = Field(default=None, max_length=60)
    #: "beginner" | "intermediate" | "advanced". Presentation only — the repository drops any
    #: other value, and nothing here touches authorization or entitlement.
    experience_mode: Optional[str] = None


# ── profile ──────────────────────────────────────────────────────────────────

@router.post("/profile/sync")
def sync_profile(body: ProfileSyncBody, user: str = Depends(require_clerk_user)):
    """Create-or-refresh the caller's profile (first successful login creates it)."""
    return ProfilesRepository(_client()).sync(
        user, email=body.email, full_name=body.full_name, avatar_url=body.avatar_url
    )


@router.get("/profile")
def get_profile(user: str = Depends(require_clerk_user)):
    profile = ProfilesRepository(_client()).get(user)
    if profile is None:
        raise HTTPException(status_code=404, detail="No profile yet — sync one first.")
    return profile


# ── watchlists ───────────────────────────────────────────────────────────────

@router.get("/watchlists")
def list_watchlists(user: str = Depends(require_clerk_user)):
    return {"watchlists": WatchlistsRepository(_client()).list_with_items(user)}


@router.post("/watchlists", status_code=201)
def create_watchlist(body: WatchlistCreateBody, user: str = Depends(require_clerk_user)):
    from src.services.database.repositories.watchlists import MAX_LISTS

    created = WatchlistsRepository(_client()).create(user, body.name, body.tickers)
    if created is None:
        raise HTTPException(status_code=409, detail=f"Watchlist limit reached ({MAX_LISTS}).")
    return created


@router.get("/watchlists/{watchlist_id}")
def get_watchlist(watchlist_id: str, user: str = Depends(require_clerk_user)):
    found = WatchlistsRepository(_client()).get(user, watchlist_id)
    if found is None:
        raise HTTPException(status_code=404, detail="Watchlist not found.")
    return found


@router.patch("/watchlists/{watchlist_id}")
def update_watchlist(
    watchlist_id: str, body: WatchlistPatchBody, user: str = Depends(require_clerk_user)
):
    from src.services.database.repositories.watchlists import SORT_KEYS

    if body.sort_key is not None and body.sort_key not in SORT_KEYS:
        raise HTTPException(status_code=422, detail=f"sort_key must be one of: {', '.join(SORT_KEYS)}")
    if not WatchlistsRepository(_client()).update(
        user, watchlist_id, name=body.name, is_default=body.is_default, sort_key=body.sort_key,
    ):
        raise HTTPException(status_code=404, detail="Watchlist not found.")
    return {"ok": True}


@router.put("/watchlists/order")
def reorder_watchlists(body: OrderBody, user: str = Depends(require_clerk_user)):
    if not WatchlistsRepository(_client()).reorder_lists(user, body.order):
        raise HTTPException(status_code=422, detail="The order must name each of your watchlists exactly once.")
    return {"ok": True}


@router.delete("/watchlists/{watchlist_id}")
def delete_watchlist(watchlist_id: str, user: str = Depends(require_clerk_user)):
    if not WatchlistsRepository(_client()).delete(user, watchlist_id):
        raise HTTPException(status_code=404, detail="Watchlist not found.")
    return {"ok": True}


@router.post("/watchlists/{watchlist_id}/tickers", status_code=201)
def add_watchlist_ticker(
    watchlist_id: str, body: TickerBody, user: str = Depends(require_clerk_user)
):
    from src.services.database.repositories.watchlists import MAX_TICKERS

    outcome = WatchlistsRepository(_client()).add(user, watchlist_id, body.ticker)
    if outcome == "not_found":
        raise HTTPException(status_code=404, detail="Watchlist not found.")
    if outcome == "invalid":
        raise HTTPException(status_code=422, detail="That is not a valid ticker symbol.")
    if outcome == "full":
        raise HTTPException(status_code=409, detail=f"This watchlist is full ({MAX_TICKERS} symbols).")
    # "exists" is success: adding a symbol that is already tracked changes nothing.
    return {"ok": True, "outcome": outcome}


@router.patch("/watchlists/{watchlist_id}/tickers/{ticker}")
def update_watchlist_item(
    watchlist_id: str, ticker: str, body: ItemPatchBody, user: str = Depends(require_clerk_user)
):
    if not WatchlistsRepository(_client()).update_item(
        user, watchlist_id, ticker, note=body.note, tags=body.tags, clear_note=body.clear_note,
    ):
        raise HTTPException(status_code=404, detail="That symbol is not in this watchlist.")
    return {"ok": True}


@router.put("/watchlists/{watchlist_id}/order")
def reorder_watchlist_items(
    watchlist_id: str, body: OrderBody, user: str = Depends(require_clerk_user)
):
    if not WatchlistsRepository(_client()).reorder_items(user, watchlist_id, body.order):
        raise HTTPException(status_code=422, detail="The order must name each symbol in the list exactly once.")
    return {"ok": True}


@router.post("/watchlists/{watchlist_id}/tickers/{ticker}/move")
def move_watchlist_item(
    watchlist_id: str, ticker: str, body: MoveBody, user: str = Depends(require_clerk_user)
):
    outcome = WatchlistsRepository(_client()).move_item(user, watchlist_id, body.to_watchlist_id, ticker)
    if outcome == "not_found":
        raise HTTPException(status_code=404, detail="Watchlist or symbol not found.")
    if outcome == "full":
        raise HTTPException(status_code=409, detail="The destination watchlist is full.")
    return {"ok": True, "outcome": outcome}


@router.delete("/watchlists/{watchlist_id}/tickers/{ticker}")
def remove_watchlist_ticker(
    watchlist_id: str, ticker: str, user: str = Depends(require_clerk_user)
):
    if not WatchlistsRepository(_client()).remove_ticker(user, watchlist_id, ticker):
        raise HTTPException(status_code=404, detail="Watchlist not found.")
    return {"ok": True}


# ── research context per ticker ──────────────────────────────────────────────

@router.get("/history/latest")
def latest_research(
    tickers: str = Query(..., max_length=2200), user: str = Depends(require_clerk_user)
):
    """The caller's most recent research verdict per ticker, with its evidence grade.

    Context for the tracker and the order ticket, never an instruction: a
    verdict is shown with its confidence and evidence grade, and nothing in
    this product turns one into an order.
    """
    symbols = [t.strip().upper() for t in tickers.split(",") if t.strip()][:200]
    return {"latest": AnalysisRepository(_client()).latest_by_ticker(user, symbols)}


# ── alerts ───────────────────────────────────────────────────────────────────

class AlertBody(BaseModel):
    ticker: str = Field(min_length=1, max_length=10)
    kind: str = Field(min_length=1, max_length=20)
    threshold: Optional[float] = None
    threshold_high: Optional[float] = None
    direction: Optional[str] = Field(default=None, max_length=10)
    period_days: Optional[int] = None
    form_types: list[str] = Field(default_factory=list, max_length=11)
    repeat: bool = False
    note: Optional[str] = Field(default=None, max_length=280)


class AlertPatchBody(BaseModel):
    status: Optional[str] = Field(default=None, max_length=10)
    definition: Optional[AlertBody] = None


def _alert_baseline(definition: dict[str, Any]) -> tuple[Optional[float], Optional[str]]:
    """Validate the symbol against real data and take the baseline observation.

    A symbol no provider recognises is refused (422); one that cannot be
    checked because every provider is failing is refused too (503), rather than
    stored unverified and silently never firing.
    """
    symbol = definition["ticker"]
    if definition["kind"] == "new_filing":
        try:
            filings = providers.filings.sec.get_filings(symbol, limit=20)
        except Exception:  # noqa: BLE001 — the SEC index is the only source
            raise HTTPException(status_code=503, detail="SEC EDGAR could not be reached to verify this company.")
        if not filings:
            raise HTTPException(status_code=422, detail=f"SEC EDGAR has no filings for {symbol}.")
        forms = definition.get("form_types") or []
        wanted = [f for f in filings if not forms or str(f.get("form", "")).upper() in forms]
        return None, (wanted[0].get("accession") if wanted else "none")
    result = providers.market_data.get_price(symbol)
    if not result.ok or result.data is None:
        if getattr(result, "outage", False):
            raise HTTPException(status_code=503, detail=f"No price provider answered for {symbol}; try again shortly.")
        raise HTTPException(status_code=422, detail=f"No provider recognizes {symbol}.")
    if definition["kind"] in ("cross_above", "cross_below", "range_exit"):
        return float(result.data.price), None
    return None, None


@router.get("/alerts")
def list_alerts(ticker: Optional[str] = Query(None, max_length=10), user: str = Depends(require_clerk_user)):
    from src.services.database.repositories import AlertsRepository

    return {"alerts": AlertsRepository(_client()).list(user, ticker)}


@router.post("/alerts", status_code=201)
def create_alert(body: AlertBody, user: str = Depends(require_clerk_user)):
    from src.services.database.repositories import AlertsRepository
    from src.services.database.repositories.alerts import (
        MAX_ALERTS_PER_USER, AlertValidationError, validate_definition,
    )

    try:
        definition = validate_definition(body.model_dump())
    except AlertValidationError as e:
        raise HTTPException(status_code=422, detail=str(e)) from e
    client = _client()
    baseline_value, baseline_text = _alert_baseline(definition)
    created = AlertsRepository(client).create(user, definition, baseline_value, baseline_text)
    if created is None:
        raise HTTPException(status_code=409, detail=f"Alert limit reached ({MAX_ALERTS_PER_USER}).")
    return created


@router.patch("/alerts/{alert_id}")
def update_alert(alert_id: str, body: AlertPatchBody, user: str = Depends(require_clerk_user)):
    from src.services.database.repositories import AlertsRepository
    from src.services.database.repositories.alerts import AlertValidationError, validate_definition

    definition = None
    try:
        if body.definition is not None:
            definition = validate_definition(body.definition.model_dump())
        updated = AlertsRepository(_client()).update(user, alert_id, definition, body.status)
    except AlertValidationError as e:
        raise HTTPException(status_code=422, detail=str(e)) from e
    if updated is None:
        raise HTTPException(status_code=404, detail="Alert not found.")
    return updated


@router.delete("/alerts/{alert_id}")
def delete_alert(alert_id: str, user: str = Depends(require_clerk_user)):
    from src.services.database.repositories import AlertsRepository

    if not AlertsRepository(_client()).delete(user, alert_id):
        raise HTTPException(status_code=404, detail="Alert not found.")
    return {"ok": True}


@router.get("/alerts/events")
def alert_events(limit: int = Query(50, ge=1, le=200), user: str = Depends(require_clerk_user)):
    from src.services.database.repositories import AlertsRepository

    return {"events": AlertsRepository(_client()).events(user, limit)}


# ── notifications ────────────────────────────────────────────────────────────

@router.get("/notifications")
def list_notifications(
    unread: bool = Query(False), limit: int = Query(50, ge=1, le=200), user: str = Depends(require_clerk_user)
):
    from src.services.database.repositories import NotificationsRepository

    return NotificationsRepository(_client()).list(user, unread_only=unread, limit=limit)


@router.post("/notifications/{notification_id}/read")
def read_notification(notification_id: str, user: str = Depends(require_clerk_user)):
    from src.services.database.repositories import NotificationsRepository

    if not NotificationsRepository(_client()).mark_read(user, notification_id):
        raise HTTPException(status_code=404, detail="Notification not found.")
    return {"ok": True}


@router.post("/notifications/read-all")
def read_all_notifications(user: str = Depends(require_clerk_user)):
    from src.services.database.repositories import NotificationsRepository

    return {"marked": NotificationsRepository(_client()).mark_read(user)}


# ── portfolio positions ──────────────────────────────────────────────────────

@router.get("/portfolio")
def list_positions(user: str = Depends(require_clerk_user)):
    return {"positions": PortfolioRepository(_client()).list(user)}


@router.post("/portfolio", status_code=201)
def upsert_position(body: PositionCreateBody, user: str = Depends(require_clerk_user)):
    position = PortfolioRepository(_client()).upsert(
        user, body.ticker, body.shares, body.average_price
    )
    if position is None:
        raise HTTPException(status_code=422, detail="Invalid ticker, shares, or price.")
    return position


@router.patch("/portfolio/{position_id}")
def patch_position(
    position_id: str, body: PositionPatchBody, user: str = Depends(require_clerk_user)
):
    position = PortfolioRepository(_client()).update(
        user, position_id, shares=body.shares, average_price=body.average_price
    )
    if position is None:
        raise HTTPException(status_code=404, detail="Position not found.")
    return position


@router.delete("/portfolio/{position_id}")
def delete_position(position_id: str, user: str = Depends(require_clerk_user)):
    if not PortfolioRepository(_client()).delete(user, position_id):
        raise HTTPException(status_code=404, detail="Position not found.")
    return {"ok": True}


# ── analysis history ─────────────────────────────────────────────────────────

@router.get("/history")
def list_history(
    user: str = Depends(require_clerk_user),
    ticker: Optional[str] = Query(default=None, max_length=10),
    verdict: Optional[str] = Query(default=None, max_length=20),
    date_from: Optional[str] = Query(default=None, alias="from"),
    date_to: Optional[str] = Query(default=None, alias="to"),
    q: Optional[str] = Query(default=None, max_length=60),
    sort: str = Query(default="newest", pattern="^(newest|oldest|confidence)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
):
    return AnalysisRepository(_client()).list(
        user,
        ticker=ticker,
        verdict=verdict,
        date_from=date_from,
        date_to=date_to,
        search=q,
        sort=sort,
        page=page,
        page_size=page_size,
    )


@router.get("/history/compare")
def compare_history(
    a: str = Query(...),
    b: str = Query(...),
    user: str = Depends(require_clerk_user),
):
    """Deterministic factor-level comparison of two stored runs (backend math only)."""
    result = AnalysisRepository(_client()).compare(user, a, b)
    if result is None:
        raise HTTPException(status_code=404, detail="One or both analyses were not found.")
    return result


@router.get("/history/{history_id}")
def get_history(history_id: str, user: str = Depends(require_clerk_user)):
    row = AnalysisRepository(_client()).get(user, history_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Analysis not found.")
    return row


@router.delete("/history/{history_id}")
def delete_history(history_id: str, user: str = Depends(require_clerk_user)):
    if not AnalysisRepository(_client()).delete(user, history_id):
        raise HTTPException(status_code=404, detail="Analysis not found.")
    return {"ok": True}


# ── saved reports ────────────────────────────────────────────────────────────

@router.get("/saved-reports")
def list_saved_reports(user: str = Depends(require_clerk_user)):
    return {"saved": AnalysisRepository(_client()).list_saved(user)}


@router.post("/saved-reports", status_code=201)
def create_saved_report(
    body: SavedReportCreateBody, user: str = Depends(require_clerk_user)
):
    saved = AnalysisRepository(_client()).save_report(
        user, body.analysis_history_id, body.custom_title, body.notes
    )
    if saved is None:
        raise HTTPException(status_code=404, detail="Analysis not found.")
    return saved


@router.patch("/saved-reports/{saved_id}")
def patch_saved_report(
    saved_id: str, body: SavedReportPatchBody, user: str = Depends(require_clerk_user)
):
    saved = AnalysisRepository(_client()).update_saved(
        user, saved_id, custom_title=body.custom_title, notes=body.notes
    )
    if saved is None:
        raise HTTPException(status_code=404, detail="Saved report not found.")
    return saved


@router.delete("/saved-reports/{saved_id}")
def delete_saved_report(saved_id: str, user: str = Depends(require_clerk_user)):
    if not AnalysisRepository(_client()).delete_saved(user, saved_id):
        raise HTTPException(status_code=404, detail="Saved report not found.")
    return {"ok": True}


# ── preferences ──────────────────────────────────────────────────────────────

@router.get("/preferences")
def get_preferences(user: str = Depends(require_clerk_user)):
    return PreferencesRepository(_client()).get(user) or {}


@router.patch("/preferences")
def patch_preferences(
    body: PreferencesPatchBody, user: str = Depends(require_clerk_user)
):
    try:
        return PreferencesRepository(_client()).patch(
            user, body.model_dump(exclude_unset=True)
        ) or {}
    except Exception as exc:  # noqa: BLE001 — translated into a stable API contract
        if _store_unreachable(exc):
            logger.error("preference store unreachable (%s): %s", type(exc).__name__, exc)
            raise _preferences_unavailable() from exc
        code = getattr(exc, "code", None)
        if code is None and exc.args and isinstance(exc.args[0], dict):
            code = exc.args[0].get("code")
        if code == "PGRST204":
            logger.error("persistence schema drift on user_preferences (code=PGRST204)")
            raise HTTPException(
                status_code=503,
                detail={
                    "code": "PERSISTENCE_SCHEMA_DRIFT",
                    "message": "Preferences storage is missing a required deployed migration.",
                    "retryable": False,
                },
            ) from exc
        raise


# ── who am I ─────────────────────────────────────────────────────────────────

@router.get("/me/capabilities")
def get_capabilities(
    request: Request,
    user: str = Depends(require_clerk_user),
    authorization: str = Header(default=""),
):
    """What this caller may do, and how they have asked to be shown it.

    A convenience for drawing navigation, not a security boundary: every
    route re-checks its own permission on every request, so a client that
    lies to itself about this response gains nothing.

    Carries no token, no Clerk private metadata, no bootstrap list and
    nothing about any other account.

    Degrades rather than fails. With persistence unavailable the role
    resolves to `user` and the experience mode to the default, because being
    unable to read a preference is not a reason to refuse to render.
    """
    experience_mode = DEFAULT_EXPERIENCE_MODE
    chosen = False
    available = False
    client = database.get_client()
    if client is not None:
        try:
            stored = (PreferencesRepository(client).get(user) or {}).get("experience_mode")
            available = True
        except Exception:  # noqa: BLE001 — navigation must survive a db fault
            logger.exception("preference lookup failed; using the default experience")
            stored = None
        if stored in ("beginner", "intermediate", "advanced"):
            experience_mode = stored
            chosen = True

    payload = authz.capabilities_for(user, experience_mode)
    # Whether the stored answer could be read at all, and so whether a new one
    # could be kept. Distinct from "no answer stored".
    payload["preferences_available"] = available
    # `experience_mode_chosen` is the gate the mode selector keys off, and the
    # selector asks a question whose answer must be saved. "Never asked" and
    # "asked, answered advanced" produce the same mode and must not produce the
    # same first-run experience, so for a store that can be read it is true only
    # once an answer exists. For one that cannot be read, "never asked" is not
    # known and nothing can be saved, so the gate stays shut: reporting false
    # there sent every account to a selector that could not record a click.
    payload["experience_mode_chosen"] = chosen or not available

    # Entitlement is Clerk's to assert, not ours to infer. It is read from the
    # verified token when the session template carries it, and reported as
    # null — "the backend cannot say" — when it does not, rather than being
    # guessed as false and downgrading a paying subscriber.
    claims = verify_token_claims(
        authorization[7:].strip() if authorization.lower().startswith("bearer ") else ""
    ) or {}
    metadata = claims.get("public_metadata") or claims.get("publicMetadata") or {}
    raw_pro = metadata.get("isPro") if isinstance(metadata, dict) else None
    payload["is_pro"] = raw_pro if isinstance(raw_pro, bool) else None
    return payload


# ── research sessions ────────────────────────────────────────────────────────
# An investigation that survives: workspace state, notebook and activity,
# all scoped to the signed-in user.

class SessionCreateBody(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    description: Optional[str] = Field(default=None, max_length=2000)
    tags: list[str] = Field(default_factory=list, max_length=12)
    workspace_state: Optional[dict[str, Any]] = None


class SessionPatchBody(BaseModel):
    title: Optional[str] = Field(default=None, max_length=120)
    description: Optional[str] = Field(default=None, max_length=2000)
    tags: Optional[list[str]] = Field(default=None, max_length=12)
    status: Optional[str] = None
    color: Optional[str] = Field(default=None, max_length=32)
    icon: Optional[str] = Field(default=None, max_length=32)
    workspace_state: Optional[dict[str, Any]] = None
    touch: bool = False


class NoteBody(BaseModel):
    body: str = Field(default="", max_length=20000)
    refs: list[dict[str, Any]] = Field(default_factory=list)
    tags: list[str] = Field(default_factory=list, max_length=12)
    pinned: Optional[bool] = None


@router.get("/sessions")
def list_sessions(user: str = Depends(require_clerk_user), status: Optional[str] = None):
    return {"sessions": SessionsRepository(_client()).list(user, status)}


@router.post("/sessions", status_code=201)
def create_session(body: SessionCreateBody, user: str = Depends(require_clerk_user)):
    created = SessionsRepository(_client()).create(
        user, body.title, body.description, body.tags, body.workspace_state
    )
    if created is None:
        raise HTTPException(status_code=409, detail="Session limit reached (100).")
    return created


@router.get("/sessions/search")
def search_sessions(q: str = Query(..., max_length=80), user: str = Depends(require_clerk_user)):
    return SessionsRepository(_client()).search(user, q)


@router.get("/sessions/{session_id}")
def get_session(session_id: str, user: str = Depends(require_clerk_user)):
    repo = SessionsRepository(_client())
    session = repo.get(user, session_id)
    if session is None:
        raise HTTPException(status_code=404, detail="Session not found.")
    repo.touch(user, session_id)
    session["notes"] = repo.list_notes(user, session_id)
    return session


@router.patch("/sessions/{session_id}")
def patch_session(session_id: str, body: SessionPatchBody, user: str = Depends(require_clerk_user)):
    updated = SessionsRepository(_client()).patch(
        user, session_id, body.model_dump(exclude_unset=True)
    )
    if updated is None:
        raise HTTPException(status_code=404, detail="Session not found.")
    return updated


@router.delete("/sessions/{session_id}")
def delete_session(session_id: str, user: str = Depends(require_clerk_user)):
    if not SessionsRepository(_client()).delete(user, session_id):
        raise HTTPException(status_code=404, detail="Session not found.")
    return {"ok": True}


@router.post("/sessions/{session_id}/notes", status_code=201)
def add_note(session_id: str, body: NoteBody, user: str = Depends(require_clerk_user)):
    note = SessionsRepository(_client()).add_note(
        user, session_id, body.body, body.refs, body.tags
    )
    if note is None:
        raise HTTPException(status_code=404, detail="Session not found.")
    return note


@router.patch("/notes/{note_id}")
def patch_note(note_id: str, body: NoteBody, user: str = Depends(require_clerk_user)):
    note = SessionsRepository(_client()).patch_note(
        user, note_id, body.model_dump(exclude_unset=True)
    )
    if note is None:
        raise HTTPException(status_code=404, detail="Note not found.")
    return note


@router.delete("/notes/{note_id}")
def delete_note(note_id: str, user: str = Depends(require_clerk_user)):
    if not SessionsRepository(_client()).delete_note(user, note_id):
        raise HTTPException(status_code=404, detail="Note not found.")
    return {"ok": True}


# Benchmarks a portfolio can be measured against. Symbols rather than
# hardcoded UI logic, so adding one is a line here and nothing in the client.
BENCHMARKS: dict[str, str] = {
    "SPY": "S&P 500",
    "QQQ": "Nasdaq 100",
    "IWM": "Russell 2000",
}
DEFAULT_BENCHMARK = "SPY"

# How much history each range needs. `max` asks for five years and takes
# whatever the vendors actually have — the curve reports its own span.
RANGE_PERIODS: dict[str, str] = {
    "1W": "1mo", "1M": "3mo", "3M": "3mo",
    "6M": "6mo", "1Y": "1y", "MAX": "5y",
}
# Trading sessions to keep for a range, after fetching a period wide enough
# to cover it. Trimming client-side beats a second vendor call per range.
RANGE_SESSIONS: dict[str, Optional[int]] = {
    "1W": 5, "1M": 22, "3M": 64, "6M": 128, "1Y": 253, "MAX": None,
}


def _price_history(
    tickers: list[str], period: str = "3mo",
) -> tuple[dict[str, Any], dict[str, list]]:
    """Current quotes and daily closes for every held ticker, fetched in parallel.

    Two things this does not do. It does not open a second market-data path:
    the call is `market_data.get_series`, the same one `/api/quotes` makes,
    out of the same cache — so a portfolio page opened after a watchlist page
    costs nothing. And it no longer walks the symbols in sequence: a
    twenty-name book was twenty round trips end to end, which on a cold cache
    was the whole page load. `map_concurrent` bounds the fan-out so vendor
    token buckets are paced rather than burst through.

    Per-symbol failures stay per-symbol: one unreachable ticker returns an
    error entry and the rest of the book still values.
    """
    symbols = tickers[:25]
    if not symbols:
        return {}, {}

    def fetch(symbol: str) -> tuple[str, dict[str, Any], Optional[list]]:
        try:
            result = providers.market_data.get_series(symbol, period)
            if not result.ok or len(result.data.bars) < 2:
                return symbol, {"error": "no market data"}, None
            series = [(str(bar.date), float(bar.close)) for bar in result.data.bars if bar.close]
            if len(series) < 2:
                return symbol, {"error": "no market data"}, None
            last, prev = series[-1][1], series[-2][1]
            return symbol, {
                "price": round(last, 2),
                "change_1d": round((last / prev - 1) * 100, 2) if prev else None,
                "source": result.source,
                "stale": result.stale,
            }, series
        except Exception as exc:  # noqa: BLE001 — one bad symbol never fails the book
            logger.warning("portfolio quote failed for %s: %s", symbol, exc)
            return symbol, {"error": "unavailable"}, None

    quotes: dict[str, Any] = {}
    closes: dict[str, list] = {}
    for outcome in map_concurrent(fetch, symbols, timeout=25.0, label="portfolio.prices"):
        if not outcome.ok or outcome.value is None:
            continue
        symbol, quote, series = outcome.value
        quotes[symbol] = quote
        if series:
            closes[symbol] = series
    # A symbol the fan-out lost entirely still needs an entry, or the holding
    # would silently vanish from the coverage count.
    for symbol in symbols:
        quotes.setdefault(symbol, {"error": "unavailable"})
    return quotes, closes


def _trim(series: list[tuple[str, float]], sessions: Optional[int]) -> list[tuple[str, float]]:
    return series[-sessions:] if sessions and len(series) > sessions else series


@router.get("/portfolio/intelligence")
def portfolio_intelligence_report(
    user: str = Depends(require_clerk_user),
    range: str = Query("3M", description="1W · 1M · 3M · 6M · 1Y · MAX"),
    benchmark: str = Query(DEFAULT_BENCHMARK, description="Benchmark symbol"),
):
    """Valuation, concentration, exposure and risk over the caller's book.

    Three things are assembled here, all from data the product already has:

    * **Valuation** — shares × current price against shares × average cost,
      per holding and in total. Prices come through the existing market-data
      provider chain; a holding whose price is unreachable is reported as
      unpriced and excluded from the totals rather than valued at its own
      cost, which would report it as exactly break-even.
    * **A historical value curve** — today's share counts marked against the
      real daily closes the same provider call already returned. Not a track
      record, and the payload says so.
    * **Concentration, exposure and risk** — the arithmetic in
      ``src.services.portfolio_intelligence``, now weighted by current market
      value when prices are available and by cost basis when they are not.
    """
    client = _client()
    positions = PortfolioRepository(client).list(user)
    tickers = sorted({str(p.get("ticker") or "").upper() for p in positions if p.get("ticker")})

    window = range.upper() if range.upper() in RANGE_PERIODS else "3M"
    period = RANGE_PERIODS[window]
    bench_symbol = benchmark.upper() if benchmark.upper() in BENCHMARKS else DEFAULT_BENCHMARK

    # The benchmark rides the same fan-out as the holdings rather than being
    # a separate sequential call after them — it is one more symbol, and
    # fetching it apart would add a full round trip to every page load.
    quotes, closes = _price_history(tickers + [bench_symbol], period) if tickers else ({}, {})
    bench_series = closes.pop(bench_symbol, None) if bench_symbol not in tickers else closes.get(bench_symbol)
    quotes.pop(bench_symbol, None) if bench_symbol not in tickers else None

    trimmed = {t: _trim(series, RANGE_SESSIONS[window]) for t, series in closes.items()}
    valuation = portfolio_intelligence.value_positions(positions, quotes)
    curve = portfolio_intelligence.value_curve(positions, trimmed)

    market_values = {
        row["ticker"]: row["current_value"]
        for row in valuation["rows"]
        if row.get("priced") and row.get("current_value")
    }

    analyses = AnalysisRepository(client).latest_by_ticker(user, tickers) if tickers else {}
    report = portfolio_intelligence.analyse(positions, analyses, market_values or None)
    report["headlines"] = portfolio_intelligence.headlines(report)
    report["analysed"] = analyses
    report["valuation"] = valuation
    report["curve"] = curve

    # ── analytics over the same history the curve is drawn from ─────────────
    # All descriptive, all named for what they are: no Sharpe (no defensible
    # risk-free series exists here), no portfolio volatility from per-name
    # scores, and the benchmark difference is a return difference and says so.
    values = [p["value"] for p in curve["points"]] if curve else []
    report["risk"]["volatility_pct"] = portfolio_intelligence.volatility(values)
    report["risk"]["max_drawdown"] = portfolio_intelligence.max_drawdown(values)
    report["risk"]["holding_drawdowns"] = sorted(
        (
            {"ticker": t, **(portfolio_intelligence.max_drawdown([c for _, c in series]) or {})}
            for t, series in trimmed.items() if len(series) > 1
        ),
        key=lambda r: r.get("pct", 0.0),
    )[:5]
    report["correlation"] = portfolio_intelligence.correlation_matrix(trimmed)
    report["contributions"] = portfolio_intelligence.contributions(valuation["rows"])
    report["benchmark"] = (
        portfolio_intelligence.benchmark_comparison(
            curve["points"], _trim(bench_series, RANGE_SESSIONS[window]),
            symbol=bench_symbol, label=BENCHMARKS[bench_symbol],
        )
        if curve and bench_series else None
    )
    report["range"] = window
    report["ranges"] = list(RANGE_PERIODS)
    report["benchmarks"] = [{"symbol": s, "label": l} for s, l in BENCHMARKS.items()]
    # The product prices US equities through USD-denominated vendors; stating
    # it lets the UI format without guessing, and makes the assumption
    # visible if a non-USD venue is ever added.
    report["currency"] = "USD"
    return report

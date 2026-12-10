"""The daily Supabase touch: one small read, off in tests and when unconfigured."""
from unittest.mock import MagicMock

import pytest

from src.services import database
from src.services.database import keepalive


@pytest.fixture(autouse=True)
def _reset():
    yield
    database.set_client_for_testing(None)
    keepalive.stop()


def test_touch_reads_one_profile_id():
    client = MagicMock()
    database.set_client_for_testing(client)
    assert keepalive.touch() is True
    client.table.assert_called_once_with("profiles")
    client.table.return_value.select.assert_called_once_with("clerk_user_id")
    client.table.return_value.select.return_value.limit.assert_called_once_with(1)


def test_touch_reports_a_failed_read_without_raising():
    client = MagicMock()
    client.table.return_value.select.return_value.limit.return_value.execute.side_effect = RuntimeError("paused")
    database.set_client_for_testing(client)
    assert keepalive.touch() is False


def test_touch_without_persistence_is_a_no_op(monkeypatch):
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)
    database.set_client_for_testing(None)
    assert keepalive.touch() is False


@pytest.mark.parametrize("raw, hours", [("24", 24.0), ("6", 6.0), ("0", 0.0), ("-1", 0.0), ("nonsense", 24.0)])
def test_interval_setting(monkeypatch, raw, hours):
    monkeypatch.setenv("PERSISTENCE_KEEPALIVE_HOURS", raw)
    assert keepalive.interval_hours() == hours


def test_it_never_starts_under_test(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "service-role-key-value")
    assert keepalive.start() is False


def test_it_does_not_start_when_turned_off(monkeypatch):
    monkeypatch.setenv("PERSISTENCE_KEEPALIVE_HOURS", "0")
    monkeypatch.delenv("PYTEST_CURRENT_TEST", raising=False)
    assert keepalive.start() is False

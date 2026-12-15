"""
New Pandit Ji get a one-time joining bonus (signup_rewards.PANDIT_JOINING_BONUS)
when admin approves them -- never twice, even if approved again after a
rejection, and a wallet failure never breaks the approval.
"""

from types import SimpleNamespace

import pytest

import signup_rewards


class FakeQuery:
    def __init__(self, rows):
        self.rows = rows

    def select(self, *_args, **_kwargs):
        return self

    def eq(self, column, value):
        self.rows = [row for row in self.rows if row.get(column) == value]
        return self

    def limit(self, _count):
        return self

    def execute(self):
        return SimpleNamespace(data=self.rows)


class FakeClient:
    def __init__(self, transactions):
        self.transactions = transactions

    def table(self, name):
        assert name == "wallet_transactions"
        return FakeQuery(list(self.transactions))


@pytest.fixture
def ledger(monkeypatch):
    """In-memory wallet: credits land in `transactions`."""
    transactions = []

    def fake_credit(user_id, amount, reason, reference_type=None, reference_id=None):
        transactions.append({"user_id": user_id, "amount": amount, "reason": reason, "reference_id": reference_id})
        return amount

    monkeypatch.setattr(signup_rewards, "service_supabase", FakeClient(transactions))
    monkeypatch.setattr(signup_rewards, "credit_wallet", fake_credit)
    return transactions


def test_bonus_is_paid_on_first_approval(ledger):
    assert signup_rewards.grant_pandit_joining_bonus({"id": "p1", "user_id": "u1"}) is True
    assert ledger == [{"user_id": "u1", "amount": 51, "reason": "pandit_joining_bonus", "reference_id": "p1"}]


def test_bonus_is_never_paid_twice(ledger):
    pandit = {"id": "p1", "user_id": "u1"}
    signup_rewards.grant_pandit_joining_bonus(pandit)
    # e.g. rejected later, then approved again
    assert signup_rewards.grant_pandit_joining_bonus(pandit) is False
    assert len(ledger) == 1


def test_each_pandit_gets_their_own_bonus(ledger):
    signup_rewards.grant_pandit_joining_bonus({"id": "p1", "user_id": "u1"})
    assert signup_rewards.grant_pandit_joining_bonus({"id": "p2", "user_id": "u2"}) is True
    assert [row["user_id"] for row in ledger] == ["u1", "u2"]


def test_no_account_no_bonus(ledger):
    assert signup_rewards.grant_pandit_joining_bonus({"id": "p1", "user_id": None}) is False
    assert ledger == []


def test_wallet_failure_does_not_raise(monkeypatch, ledger):
    def broken_credit(**_kwargs):
        raise RuntimeError("db down")

    monkeypatch.setattr(signup_rewards, "credit_wallet", broken_credit)
    assert signup_rewards.grant_pandit_joining_bonus({"id": "p1", "user_id": "u1"}) is False

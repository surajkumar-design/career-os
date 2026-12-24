"""Persistent unread reminders for the single-host support API."""
import asyncio
import logging
import os
import sqlite3
import time
from contextlib import closing
from datetime import datetime
from pathlib import Path

from fastapi import HTTPException

if __package__:
    from .admin_service import request_admin, table_rows
    from .notifications import notify_support_reply
else:
    from admin_service import request_admin, table_rows
    from notifications import notify_support_reply


def database():
    path = os.getenv("SUPPORT_REMINDER_DB") or Path(__file__).with_name("reminders.sqlite3")
    db = sqlite3.connect(path)
    db.execute("""CREATE TABLE IF NOT EXISTS reminders (
        ticket TEXT PRIMARY KEY, latest REAL NOT NULL, due REAL, notified INTEGER NOT NULL
    )""")
    db.execute("""CREATE TABLE IF NOT EXISTS message_receipts (
        ticket TEXT NOT NULL, message TEXT NOT NULL, status TEXT NOT NULL,
        PRIMARY KEY(ticket, message)
    )""")
    return db


def with_receipts(ticket, messages):
    with closing(database()) as db:
        statuses = dict(db.execute("SELECT message, status FROM message_receipts WHERE ticket=?", (ticket,)))
    return [dict(row, receipt=statuses.get(row["id"], "sent")) for row in messages]


def acknowledge(ticket, ids, status):
    with closing(database()) as db, db:
        db.executemany("""
            INSERT INTO message_receipts VALUES (?, ?, ?)
            ON CONFLICT(ticket, message) DO UPDATE SET status=excluded.status
            WHERE status='delivered' AND excluded.status='seen'
        """, [(ticket, message, status) for message in ids])
        return db.total_changes > 0


def record(ticket, created_at, *, unread):
    # Supabase timestamps prevent a late receipt from clearing a newer message.
    stamp = datetime.fromisoformat(created_at).timestamp()
    with closing(database()) as db, db:
        db.execute("""
            INSERT INTO reminders VALUES (?, ?, ?, 0)
            ON CONFLICT(ticket) DO UPDATE SET
              latest = excluded.latest,
              due = CASE WHEN excluded.due IS NULL THEN NULL
                         WHEN notified THEN NULL ELSE coalesce(due, excluded.due) END,
              notified = CASE WHEN excluded.due IS NULL THEN 0 ELSE notified END
            WHERE excluded.latest > latest OR (excluded.latest = latest AND excluded.due IS NULL)
        """, (ticket, stamp, stamp + 900 if unread else None))


async def dispatch_due():
    now = time.time()
    with closing(database()) as db:
        pending = db.execute("SELECT ticket, latest FROM reminders WHERE due <= ?", (now,)).fetchall()
    for ticket, latest in pending:
        try:
            rows = await table_rows("support_messages", params={
                "request_id": f"eq.{ticket}", "select": "sender,created_at,support_requests(contact_email)",
                "order": "created_at.desc", "limit": "1",
            })
            if not rows:
                continue
            row = rows[0]
            if row["sender"] == "user":
                record(ticket, row["created_at"], unread=False)
                continue
            address = (row.get("support_requests") or {}).get("contact_email")
            if not address:
                continue
            enabled = await request_admin("POST", "/rest/v1/rpc/support_email_enabled", body={"address": address})
            if enabled is not True:
                if enabled is False:
                    record(ticket, row["created_at"], unread=False)
                continue
            # Claim only if no receipt, reply or other worker won the race.
            with closing(database()) as db, db:
                claimed = db.execute("""UPDATE reminders SET notified=1, due=NULL
                    WHERE ticket=? AND latest=? AND due <= ?""", (ticket, latest, now)).rowcount
            if claimed:
                await asyncio.to_thread(notify_support_reply, address, ticket)
        except HTTPException:
            logging.getLogger(__name__).warning("Could not verify unread support reminder")


async def run():
    while True:
        await asyncio.sleep(10)
        if os.getenv("SMTP_HOST"):
            try:
                await dispatch_due()
            except Exception:
                logging.getLogger(__name__).exception("Support reminder scan failed")

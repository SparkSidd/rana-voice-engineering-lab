"""Human staff escalation tool for Northstar Medical Centre."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
import uuid

from .clinic_store import ClinicStore


def escalate_to_staff_logic(
    store: ClinicStore,
    reason: str,
    conversation_summary: str,
) -> dict[str, Any]:
    """Record an escalation ticket for human reception staff."""
    ticket_id = f"ESC-{uuid.uuid4().hex[:6].upper()}"
    entry = {
        "ticket_id": ticket_id,
        "reason": reason.strip() or "Caller requested human assistance",
        "conversation_summary": conversation_summary.strip(),
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    store.escalations.append(entry)
    return {
        "ok": True,
        "ticket_id": ticket_id,
        "message": (
            "I have logged an urgent callback request for our reception staff "
            f"(reference {ticket_id}). A staff member will follow up shortly."
        ),
    }

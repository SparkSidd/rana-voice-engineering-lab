"""Clinic information lookup tool for Northstar Medical Centre."""

from __future__ import annotations

from typing import Any

from .clinic_store import CLINIC_INFO


def get_clinic_information_logic(topic: str) -> dict[str, Any]:
    """Look up deterministic clinic information by topic."""
    cleaned = topic.strip().lower()
    for key, value in CLINIC_INFO.items():
        if key in cleaned or cleaned in key:
            return {"ok": True, "topic": key, "information": value}

    return {
        "ok": True,
        "topic": "general",
        "information": (
            f"{CLINIC_INFO['hours']} {CLINIC_INFO['location']} {CLINIC_INFO['doctors']}"
        ),
    }

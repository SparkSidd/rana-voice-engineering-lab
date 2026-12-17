"""Deterministic booking tool functions for Northstar Medical Centre."""

from __future__ import annotations

from typing import Any

from .clinic_store import (
    DEPARTMENTS,
    ClinicStore,
    normalize_date,
    normalize_department,
    normalize_time,
)


def get_departments_logic(store: ClinicStore) -> dict[str, Any]:
    """Return available clinic departments and their doctors."""
    return {
        "clinic": "Northstar Medical Centre",
        "departments": [
            {
                "name": dept.name,
                "doctor": dept.doctor,
                "description": dept.description,
                "consultation_fee_inr": dept.consultation_fee_inr,
            }
            for dept in DEPARTMENTS.values()
        ],
    }


def check_availability_logic(
    store: ClinicStore,
    department: str,
    date: str,
    preferred_time: str = "",
) -> dict[str, Any]:
    """Check deterministic slot availability for a department and date."""
    dept = normalize_department(department)
    if not dept:
        return {
            "ok": False,
            "error_code": "UNKNOWN_DEPARTMENT",
            "message": "Unknown department. Available departments: Cardiology, General Medicine, Dermatology.",
        }

    iso_date = normalize_date(date, store.reference_date)
    if not iso_date:
        return {
            "ok": False,
            "error_code": "INVALID_DATE",
            "message": "Could not parse the requested date. Please provide a valid date.",
        }

    available = store.get_available_slots(dept.name, iso_date)
    if not available:
        return {
            "ok": True,
            "available": False,
            "department": dept.name,
            "doctor": dept.doctor,
            "date": iso_date,
            "available_slots": [],
            "message": f"No slots are available for {dept.name} ({dept.doctor}) on {iso_date}.",
        }

    preferred_24 = normalize_time(preferred_time) if preferred_time.strip() else None
    if preferred_24:
        is_pref_available = preferred_24 in available
        return {
            "ok": True,
            "available": is_pref_available,
            "requested_time": preferred_24,
            "department": dept.name,
            "doctor": dept.doctor,
            "date": iso_date,
            "available_slots": available,
            "message": (
                f"{preferred_24} is available with {dept.doctor} on {iso_date}."
                if is_pref_available
                else f"{preferred_24} is not available. Open slots on {iso_date}: {', '.join(available)}."
            ),
        }

    # Filter by morning/afternoon/evening preference if given as a word
    pref_lower = preferred_time.strip().lower()
    filtered = available
    if any(w in pref_lower for w in ("morning", "subah")):
        filtered = [s for s in available if int(s.split(":")[0]) < 12]
    elif any(w in pref_lower for w in ("afternoon", "dopahar")):
        filtered = [s for s in available if 12 <= int(s.split(":")[0]) < 16]
    elif any(w in pref_lower for w in ("evening", "shaam")):
        filtered = [s for s in available if int(s.split(":")[0]) >= 16]

    return {
        "ok": True,
        "available": len(filtered) > 0,
        "department": dept.name,
        "doctor": dept.doctor,
        "date": iso_date,
        "matching_slots": filtered,
        "available_slots": available,
        "message": (
            f"Available slots for {dept.name} ({dept.doctor}) on {iso_date}: {', '.join(filtered or available)}."
        ),
    }


def create_appointment_logic(
    store: ClinicStore,
    patient_name: str,
    phone: str,
    department: str,
    date: str,
    time: str,
) -> dict[str, Any]:
    """Create an appointment in the deterministic store after validation."""
    return store.create_booking(
        patient_name=patient_name,
        phone=phone,
        department_raw=department,
        date_raw=date,
        time_raw=time,
    )

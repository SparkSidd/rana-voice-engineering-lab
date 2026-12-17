"""Unit tests for Northstar Medical Centre deterministic booking tools."""

from datetime import date
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from agent.tools import (
    ClinicStore,
    check_availability_logic,
    create_appointment_logic,
    escalate_to_staff_logic,
    get_clinic_information_logic,
    get_departments_logic,
)


def make_store() -> ClinicStore:
    # Monday, 2026-12-14 (so Friday is 2026-12-18, Sunday is 2026-12-20)
    return ClinicStore(reference_date=date(2026, 12, 14))


def test_get_departments():
    store = make_store()
    res = get_departments_logic(store)
    assert res["clinic"] == "Northstar Medical Centre"
    names = {d["name"]: d["doctor"] for d in res["departments"]}
    assert names == {
        "Cardiology": "Dr. Sharma",
        "General Medicine": "Dr. Mehta",
        "Dermatology": "Dr. Roy",
    }


def test_check_availability_english_and_hindi_relative_dates():
    store = make_store()
    # Today (2026-12-14) has 10:00 and 11:30 prebooked in Cardiology
    res_today = check_availability_logic(store, "cardiologist", "aaj", "shaam")
    assert res_today["ok"] is True
    assert res_today["department"] == "Cardiology"
    assert res_today["date"] == "2026-12-14"
    assert "16:30" in res_today["matching_slots"]
    assert "18:00" in res_today["matching_slots"]

    res_kal = check_availability_logic(store, "Dr. Sharma", "kal", "10:00")
    assert res_kal["ok"] is True
    assert res_kal["date"] == "2026-12-15"
    assert res_kal["available"] is False  # 10:00 tomorrow is prebooked


def test_create_appointment_success_and_idempotency():
    store = make_store()
    res = create_appointment_logic(
        store,
        patient_name="Aarav Verma",
        phone="9876543210",
        department="Cardiology",
        date="Friday",
        time="2:00 PM",
    )
    assert res["ok"] is True
    assert res["idempotent_replay"] is False
    assert res["reference_id"].startswith("NMC-")
    assert res["appointment"]["date"] == "2026-12-18"
    assert res["appointment"]["time"] == "14:00"
    assert res["appointment"]["doctor"] == "Dr. Sharma"

    # Idempotent replay for the same patient + slot
    replay = create_appointment_logic(
        store,
        patient_name="Aarav Verma",
        phone="+91 98765-43210",
        department="Cardiology",
        date="2026-12-18",
        time="14:00",
    )
    assert replay["ok"] is True
    assert replay["idempotent_replay"] is True
    assert replay["reference_id"] == res["reference_id"]

    # Different patient attempting the same slot must fail
    conflict = create_appointment_logic(
        store,
        patient_name="Priya Nair",
        phone="9123456789",
        department="Cardiology",
        date="2026-12-18",
        time="14:00",
    )
    assert conflict["ok"] is False
    assert conflict["error_code"] == "SLOT_UNAVAILABLE"


def test_validation_and_sunday_closed():
    store = make_store()
    bad_phone = create_appointment_logic(
        store, "Rohan", "123", "Dermatology", "tomorrow", "10:30"
    )
    assert bad_phone["ok"] is False
    assert bad_phone["error_code"] == "INVALID_PHONE"

    sunday = create_appointment_logic(
        store, "Rohan", "9876543210", "Dermatology", "Sunday", "10:30"
    )
    assert sunday["ok"] is False
    assert sunday["error_code"] == "CLINIC_CLOSED"


def test_booking_service_failure_and_escalation():
    store = make_store()
    store.simulate_booking_failure = True
    failed = create_appointment_logic(
        store, "Rohan", "9876543210", "General Medicine", "tomorrow", "11:00"
    )
    assert failed["ok"] is False
    assert failed["error_code"] == "BOOKING_SERVICE_UNAVAILABLE"

    esc = escalate_to_staff_logic(
        store,
        reason="Booking service unavailable during call",
        conversation_summary="Patient Rohan requested General Medicine tomorrow at 11:00.",
    )
    assert esc["ok"] is True
    assert esc["ticket_id"].startswith("ESC-")
    assert len(store.escalations) == 1


def test_clinic_info():
    res = get_clinic_information_logic("hours")
    assert res["ok"] is True
    assert "Monday to Saturday" in res["information"]

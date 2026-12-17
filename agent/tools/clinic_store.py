"""Deterministic in-memory clinic dataset and booking state for Northstar Medical Centre."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
import re
from typing import Any
import uuid


@dataclass(frozen=True)
class DepartmentInfo:
    name: str
    doctor: str
    description: str
    consultation_fee_inr: int


@dataclass
class AppointmentRecord:
    reference_id: str
    patient_name: str
    phone: str
    department: str
    doctor: str
    date: str  # YYYY-MM-DD
    time: str  # HH:MM (24-hour)
    created_at: str


DEPARTMENTS: dict[str, DepartmentInfo] = {
    "cardiology": DepartmentInfo(
        name="Cardiology",
        doctor="Dr. Sharma",
        description="Heart and cardiovascular consultations, ECG review, and blood pressure management.",
        consultation_fee_inr=1200,
    ),
    "general medicine": DepartmentInfo(
        name="General Medicine",
        doctor="Dr. Mehta",
        description="Primary care, fever, general health check-ups, and chronic condition follow-ups.",
        consultation_fee_inr=700,
    ),
    "dermatology": DepartmentInfo(
        name="Dermatology",
        doctor="Dr. Roy",
        description="Skin, hair, allergy, and dermatological consultations.",
        consultation_fee_inr=900,
    ),
}

CLINIC_INFO: dict[str, str] = {
    "hours": "Northstar Medical Centre is open Monday to Saturday from 9:00 AM to 7:00 PM. Closed on Sundays.",
    "location": "Northstar Medical Centre is located at 42 Parkview Avenue, Sector 18.",
    "address": "Northstar Medical Centre is located at 42 Parkview Avenue, Sector 18.",
    "fees": (
        "Consultation fees (demo schedule): General Medicine (Dr. Mehta) INR 700, "
        "Dermatology (Dr. Roy) INR 900, Cardiology (Dr. Sharma) INR 1200."
    ),
    "doctors": (
        "Our doctors are Dr. Sharma (Cardiology), Dr. Mehta (General Medicine), "
        "and Dr. Roy (Dermatology)."
    ),
    "emergency": (
        "For medical emergencies such as chest pain, severe breathing difficulty, or acute trauma, "
        "please call emergency services (112) or visit the nearest hospital emergency department immediately."
    ),
    "preparation": "Please arrive 10 minutes before your scheduled slot and carry any prior prescriptions.",
}

# Standard daily slots per department
DEFAULT_SLOTS: dict[str, list[str]] = {
    "Cardiology": ["10:00", "11:30", "14:00", "16:30", "18:00"],
    "General Medicine": ["09:30", "11:00", "12:30", "15:00", "17:00", "18:30"],
    "Dermatology": ["10:30", "12:00", "15:30", "17:30"],
}


def normalize_department(raw: str) -> DepartmentInfo | None:
    """Resolve user-provided department or doctor name to a canonical DepartmentInfo."""
    cleaned = raw.strip().lower()
    if cleaned in DEPARTMENTS:
        return DEPARTMENTS[cleaned]
    aliases = {
        "cardio": "cardiology",
        "cardiologist": "cardiology",
        "heart": "cardiology",
        "dr. sharma": "cardiology",
        "sharma": "cardiology",
        "general": "general medicine",
        "gp": "general medicine",
        "physician": "general medicine",
        "medicine": "general medicine",
        "dr. mehta": "general medicine",
        "mehta": "general medicine",
        "derm": "dermatology",
        "dermatologist": "dermatology",
        "skin": "dermatology",
        "dr. roy": "dermatology",
        "roy": "dermatology",
    }
    if cleaned in aliases:
        return DEPARTMENTS[aliases[cleaned]]
    for key, dept in DEPARTMENTS.items():
        if key in cleaned or dept.doctor.lower() in cleaned:
            return dept
    return None


def normalize_date(raw: str, reference_date: date | None = None) -> str | None:
    """Parse YYYY-MM-DD or common relative day names into YYYY-MM-DD."""
    ref = reference_date or date.today()
    cleaned = raw.strip().lower()
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", cleaned):
        try:
            datetime.strptime(cleaned, "%Y-%m-%d")
            return cleaned
        except ValueError:
            return None

    relative_map = {
        "today": ref,
        "aaj": ref,
        "tomorrow": ref + timedelta(days=1),
        "kal": ref + timedelta(days=1),
        "day after tomorrow": ref + timedelta(days=2),
        "parso": ref + timedelta(days=2),
    }
    if cleaned in relative_map:
        return relative_map[cleaned].isoformat()

    weekdays = [
        "monday",
        "tuesday",
        "wednesday",
        "thursday",
        "friday",
        "saturday",
        "sunday",
    ]
    for idx, day_name in enumerate(weekdays):
        if day_name in cleaned:
            days_ahead = (idx - ref.weekday()) % 7
            if days_ahead == 0:
                days_ahead = 7
            return (ref + timedelta(days=days_ahead)).isoformat()

    return None


def normalize_time(raw: str) -> str | None:
    """Normalize time strings like '10:00', '4:30 PM', '16:30' to 24-hour 'HH:MM'."""
    cleaned = raw.strip().lower().replace(".", "")
    m_24 = re.fullmatch(r"(\d{1,2}):(\d{2})", cleaned)
    if m_24:
        hour, minute = int(m_24.group(1)), int(m_24.group(2))
        if 0 <= hour <= 23 and 0 <= minute <= 59:
            return f"{hour:02d}:{minute:02d}"
        return None

    m_12 = re.fullmatch(r"(\d{1,2})(?::(\d{2}))?\s*(am|pm)", cleaned)
    if m_12:
        hour = int(m_12.group(1))
        minute = int(m_12.group(2) or "0")
        ampm = m_12.group(3)
        if not (1 <= hour <= 12 and 0 <= minute <= 59):
            return None
        if ampm == "pm" and hour != 12:
            hour += 12
        elif ampm == "am" and hour == 12:
            hour = 0
        return f"{hour:02d}:{minute:02d}"

    return None


def normalize_phone(raw: str) -> str | None:
    """Extract digits from a demo phone number and normalize 10-digit Indian/local numbers."""
    digits = re.sub(r"\D", "", raw.strip())
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    if 7 <= len(digits) <= 15:
        return digits
    return None


@dataclass
class ClinicStore:
    """In-memory deterministic appointment store for Northstar Medical Centre."""

    reference_date: date = field(default_factory=date.today)
    simulate_booking_failure: bool = False
    appointments: list[AppointmentRecord] = field(default_factory=list)
    escalations: list[dict[str, Any]] = field(default_factory=list)
    _prebooked_slots: set[tuple[str, str, str]] = field(default_factory=set)

    def __post_init__(self) -> None:
        # Seed deterministic pre-booked slots so unavailability tests are realistic.
        today_str = self.reference_date.isoformat()
        tomorrow_str = (self.reference_date + timedelta(days=1)).isoformat()
        self._prebooked_slots.update(
            {
                ("Cardiology", today_str, "10:00"),
                ("Cardiology", today_str, "11:30"),
                ("Cardiology", tomorrow_str, "10:00"),
                ("General Medicine", today_str, "09:30"),
                ("Dermatology", tomorrow_str, "12:00"),
            }
        )

    def _is_sunday(self, iso_date: str) -> bool:
        return datetime.strptime(iso_date, "%Y-%m-%d").date().weekday() == 6

    def _is_slot_taken(self, department: str, iso_date: str, time_24: str) -> bool:
        if (department, iso_date, time_24) in self._prebooked_slots:
            return True
        return any(
            a.department == department and a.date == iso_date and a.time == time_24
            for a in self.appointments
        )

    def get_available_slots(self, department: str, iso_date: str) -> list[str]:
        if self._is_sunday(iso_date):
            return []
        all_slots = DEFAULT_SLOTS.get(department, [])
        return [s for s in all_slots if not self._is_slot_taken(department, iso_date, s)]

    def create_booking(
        self,
        patient_name: str,
        phone: str,
        department_raw: str,
        date_raw: str,
        time_raw: str,
    ) -> dict[str, Any]:
        if self.simulate_booking_failure:
            return {
                "ok": False,
                "error_code": "BOOKING_SERVICE_UNAVAILABLE",
                "message": "The appointment booking service is temporarily unavailable.",
            }

        name = patient_name.strip()
        if len(name) < 2:
            return {
                "ok": False,
                "error_code": "INVALID_PATIENT_NAME",
                "message": "Please provide the patient's full name.",
            }

        norm_phone = normalize_phone(phone)
        if not norm_phone:
            return {
                "ok": False,
                "error_code": "INVALID_PHONE",
                "message": "Please provide a valid demo phone number (7 to 15 digits).",
            }

        dept = normalize_department(department_raw)
        if not dept:
            return {
                "ok": False,
                "error_code": "UNKNOWN_DEPARTMENT",
                "message": "Unknown department. Available departments: Cardiology, General Medicine, Dermatology.",
            }

        iso_date = normalize_date(date_raw, self.reference_date)
        if not iso_date:
            return {
                "ok": False,
                "error_code": "INVALID_DATE",
                "message": "Could not understand the date. Please specify a valid date (e.g. tomorrow, Friday, or YYYY-MM-DD).",
            }

        if self._is_sunday(iso_date):
            return {
                "ok": False,
                "error_code": "CLINIC_CLOSED",
                "message": "Northstar Medical Centre is closed on Sundays. Please choose Monday to Saturday.",
            }

        time_24 = normalize_time(time_raw)
        if not time_24:
            return {
                "ok": False,
                "error_code": "INVALID_TIME",
                "message": "Could not understand the time. Please specify a valid time slot.",
            }

        if time_24 not in DEFAULT_SLOTS[dept.name]:
            available = self.get_available_slots(dept.name, iso_date)
            return {
                "ok": False,
                "error_code": "SLOT_NOT_IN_SCHEDULE",
                "message": f"{time_24} is not a scheduled slot for {dept.name}.",
                "available_slots": available,
            }

        # Idempotent check: same patient + phone + department + date + time
        for existing in self.appointments:
            if (
                existing.patient_name.lower() == name.lower()
                and existing.phone == norm_phone
                and existing.department == dept.name
                and existing.date == iso_date
                and existing.time == time_24
            ):
                return {
                    "ok": True,
                    "idempotent_replay": True,
                    "reference_id": existing.reference_id,
                    "appointment": {
                        "reference_id": existing.reference_id,
                        "patient_name": existing.patient_name,
                        "phone": existing.phone,
                        "department": existing.department,
                        "doctor": existing.doctor,
                        "date": existing.date,
                        "time": existing.time,
                    },
                }

        if self._is_slot_taken(dept.name, iso_date, time_24):
            available = self.get_available_slots(dept.name, iso_date)
            return {
                "ok": False,
                "error_code": "SLOT_UNAVAILABLE",
                "message": f"The {time_24} slot for {dept.name} on {iso_date} is already booked.",
                "available_slots": available,
            }

        ref_id = f"NMC-{uuid.uuid4().hex[:6].upper()}"
        record = AppointmentRecord(
            reference_id=ref_id,
            patient_name=name,
            phone=norm_phone,
            department=dept.name,
            doctor=dept.doctor,
            date=iso_date,
            time=time_24,
            created_at=datetime.now(timezone.utc).isoformat(),
        )
        self.appointments.append(record)
        return {
            "ok": True,
            "idempotent_replay": False,
            "reference_id": ref_id,
            "appointment": {
                "reference_id": record.reference_id,
                "patient_name": record.patient_name,
                "phone": record.phone,
                "department": record.department,
                "doctor": record.doctor,
                "date": record.date,
                "time": record.time,
            },
        }

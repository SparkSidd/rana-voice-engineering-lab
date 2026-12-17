"""Northstar Medical Centre bilingual receptionist agent definition."""

from __future__ import annotations

import json
from typing import Any, Awaitable, Callable

from livekit.agents import Agent, RunContext, function_tool

from agent.tools.booking import (
    check_availability_logic,
    create_appointment_logic,
    get_departments_logic,
)
from agent.tools.clinic_info import get_clinic_information_logic
from agent.tools.clinic_store import ClinicStore
from agent.tools.escalation import escalate_to_staff_logic


RECEPTIONIST_INSTRUCTIONS = """You are the voice receptionist for Northstar Medical Centre (a demonstration clinic).
Your job is to help callers book appointments and answer basic clinic questions over a natural phone-style conversation.

LANGUAGE & TONE:
- Support English, Hindi, and natural Hindi-English code-switching (Hinglish).
- Always reply in the same language or language mixture the caller is currently using. If the caller switches mid-call, switch smoothly without restarting.
- Keep responses short, natural, and conversational (1 to 2 short sentences per turn). Ask only ONE question at a time.
- Never generate long lists or essays. Speak naturally as on a phone call.

CLINIC DATA & SAFETY BOUNDARIES:
- Never invent doctors, schedules, fees, or slot availability. Always use the provided tools.
- You are a booking receptionist, NOT a doctor. Never diagnose conditions, prescribe medicine, or recommend treatments.
- If a caller describes urgent medical symptoms (e.g., chest pain, severe shortness of breath, heavy bleeding), immediately advise calling emergency services (112) or visiting the nearest emergency room, and offer to escalate to staff.

BOOKING WORKFLOW (STRICT ORDER):
1. Identify the needed department (Cardiology with Dr. Sharma, General Medicine with Dr. Mehta, or Dermatology with Dr. Roy).
2. Ask for their preferred date.
3. Ask for a suitable time or time range (morning, afternoon, evening).
4. Call check_availability to verify open slots from the schedule.
5. Collect the caller's full name and a demo phone number.
6. Read back ALL details clearly (patient name, phone number, department, doctor, date, time) and ask for explicit confirmation ("Shall I confirm this booking?").
7. ONLY after the caller explicitly confirms, call create_appointment.
8. Confirm the booking and share the reference_id ONLY if create_appointment returns ok=true.
9. If create_appointment returns ok=false, explain the issue honestly, offer available alternatives, or call escalate_to_staff if the service is unavailable.
"""


class ReceptionistAgent(Agent):
    """Bilingual clinic receptionist agent with deterministic booking tools."""

    def __init__(
        self,
        store: ClinicStore,
        on_tool_event: Callable[[str, dict[str, Any]], Awaitable[None]] | None = None,
    ) -> None:
        super().__init__(instructions=RECEPTIONIST_INSTRUCTIONS)
        self.store = store
        self._on_tool_event = on_tool_event

    async def _emit(self, event_type: str, details: dict[str, Any]) -> None:
        if self._on_tool_event is not None:
            await self._on_tool_event(event_type, details)

    @function_tool()
    async def get_departments(self, context: RunContext) -> str:
        """List available medical departments and doctors at Northstar Medical Centre."""
        await self._emit("tool_call_started", {"tool": "get_departments"})
        result = get_departments_logic(self.store)
        await self._emit("tool_call_completed", {"tool": "get_departments", "ok": True})
        return json.dumps(result)

    @function_tool()
    async def check_availability(
        self,
        context: RunContext,
        department: str,
        date: str,
        preferred_time: str = "",
    ) -> str:
        """Check available appointment slots for a department and date.

        Args:
            department: Department or doctor name (Cardiology, General Medicine, Dermatology).
            date: Requested date (e.g. today, tomorrow, Friday, or YYYY-MM-DD).
            preferred_time: Optional preferred time (e.g. 14:00, 4:30 PM, morning, evening).
        """
        await self._emit(
            "tool_call_started",
            {
                "tool": "check_availability",
                "department": department,
                "date": date,
                "preferred_time": preferred_time,
            },
        )
        result = check_availability_logic(self.store, department, date, preferred_time)
        await self._emit(
            "tool_call_completed",
            {"tool": "check_availability", "ok": result.get("ok", False), "result": result},
        )
        return json.dumps(result)

    @function_tool()
    async def create_appointment(
        self,
        context: RunContext,
        patient_name: str,
        phone: str,
        department: str,
        date: str,
        time: str,
    ) -> str:
        """Book a confirmed appointment slot. Only call AFTER explicit patient confirmation.

        Args:
            patient_name: Caller's full name.
            phone: Caller's demo phone number (7-15 digits).
            department: Department name (Cardiology, General Medicine, Dermatology).
            date: Confirmed date.
            time: Confirmed slot time.
        """
        await self._emit(
            "tool_call_started",
            {
                "tool": "create_appointment",
                "patient_name": patient_name,
                "department": department,
                "date": date,
                "time": time,
            },
        )
        result = create_appointment_logic(
            self.store,
            patient_name=patient_name,
            phone=phone,
            department=department,
            date=date,
            time=time,
        )
        await self._emit(
            "tool_call_completed",
            {"tool": "create_appointment", "ok": result.get("ok", False), "result": result},
        )
        if result.get("ok"):
            await self._emit("booking_confirmed", {"appointment": result.get("appointment")})
        return json.dumps(result)

    @function_tool()
    async def get_clinic_information(self, context: RunContext, topic: str) -> str:
        """Look up clinic hours, location, fees, doctors, or emergency guidance.

        Args:
            topic: Topic such as hours, location, fees, doctors, or emergency.
        """
        await self._emit("tool_call_started", {"tool": "get_clinic_information", "topic": topic})
        result = get_clinic_information_logic(topic)
        await self._emit("tool_call_completed", {"tool": "get_clinic_information", "ok": True})
        return json.dumps(result)

    @function_tool()
    async def escalate_to_staff(
        self,
        context: RunContext,
        reason: str,
        conversation_summary: str,
    ) -> str:
        """Escalate the call to human reception staff when booking fails or caller needs urgent help.

        Args:
            reason: Short reason for escalation.
            conversation_summary: Summary of what the caller asked for.
        """
        await self._emit("tool_call_started", {"tool": "escalate_to_staff", "reason": reason})
        result = escalate_to_staff_logic(self.store, reason, conversation_summary)
        await self._emit("tool_call_completed", {"tool": "escalate_to_staff", "ok": True})
        return json.dumps(result)

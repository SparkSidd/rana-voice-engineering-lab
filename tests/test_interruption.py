"""Repeatable interruption & barge-in cancellation lifecycle tests."""

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from agent.telemetry import SessionTelemetry, redact_pii


def test_barge_in_cancels_active_turn_and_prevents_stale_state():
    events_log: list[str] = []

    async def capture(payload: dict) -> None:
        events_log.append(payload["event"]["event_type"])

    async def run() -> None:
        tel = SessionTelemetry(
            stt_model="deepgram/flux-general-multi (multi)",
            llm_model="google/gemma-4-31b-it",
            tts_model="inworld/inworld-tts-2 (Meher)",
            publisher=capture,
        )

        # Turn 1: Assistant is speaking a long response
        t1 = tel.start_new_turn()
        t1.user_transcript = "I need an appointment tomorrow"
        tel.mark_user_speech_ended()
        tel.mark_llm_started()
        await asyncio.sleep(0.005)
        tel.mark_llm_first_token()
        tel.mark_tts_started()
        await asyncio.sleep(0.005)
        tel.mark_tts_first_audio()
        tel.mark_agent_playback_started()
        await tel.record_event("agent_playback_started")

        # User interrupts mid-speech: "Actually, Friday chahiye."
        tel.mark_interruption_detected()
        await tel.record_event("interruption_detected", {"is_interruption": True})
        await asyncio.sleep(0.005)
        cancel_ms = tel.mark_generation_cancelled()
        await tel.record_event("generation_cancelled", {"interruption_cancel_ms": cancel_ms})

        assert t1.interrupted is True
        assert cancel_ms is not None and cancel_ms >= 3.0

        # Turn 2: New corrected turn must start clean and not inherit Turn 1 interruption state
        t2 = tel.start_new_turn()
        t2.user_transcript = "Actually, Friday chahiye"
        t2.detected_language = "hi"
        tel.mark_user_speech_ended()
        tel.mark_llm_started()
        await asyncio.sleep(0.005)
        tel.mark_llm_first_token()
        tel.mark_tts_started()
        await asyncio.sleep(0.005)
        tel.mark_tts_first_audio()
        e2e_2 = tel.mark_agent_playback_started()
        await tel.record_event("agent_playback_started", {"e2e_ms": e2e_2})

        assert t2.interrupted is False
        assert t2.interruption_cancel_ms is None
        assert t2.completed is True
        assert events_log == [
            "agent_playback_started",
            "interruption_detected",
            "generation_cancelled",
            "agent_playback_started",
        ]

    asyncio.run(run())


def test_telemetry_redacts_phone_numbers():
    sample = "My number is +91 98765-43210, call me"
    redacted = redact_pii(sample)
    assert "98765" not in redacted
    assert "[REDACTED_PHONE]" in redacted

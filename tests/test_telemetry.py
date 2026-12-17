"""Unit tests for monotonic telemetry and percentile calculations."""

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from agent.telemetry import SessionTelemetry, compute_percentile


def test_compute_percentile_empty_and_populated():
    assert compute_percentile([], 50) is None
    assert compute_percentile([420.0], 50) == 420.0
    assert compute_percentile([420.0], 95) == 420.0

    samples = [500.0, 600.0, 700.0, 800.0, 900.0, 1000.0, 1100.0, 1200.0, 1300.0, 1400.0]
    p50 = compute_percentile(samples, 50)
    p95 = compute_percentile(samples, 95)
    assert p50 == 950.0
    assert p95 is not None and p95 > 1300.0


def test_session_telemetry_turn_and_events():
    published: list[dict] = []

    async def fake_publisher(payload: dict) -> None:
        published.append(payload)

    async def run() -> None:
        tel = SessionTelemetry(
            stt_model="deepgram/flux-general",
            llm_model="google/gemma-4-31b-it",
            tts_model="inworld/inworld-tts-2",
            publisher=fake_publisher,
        )
        await tel.record_event("session_started", {"room": "clinic-lab-test"})
        turn = tel.start_new_turn()
        turn.user_transcript = "Hi, I need a cardiologist"
        turn.detected_language = "en"
        tel.mark_user_speech_ended()
        tel.mark_llm_started()
        await asyncio.sleep(0.01)
        ttft = tel.mark_llm_first_token()
        assert ttft is not None and ttft >= 5.0

        tel.mark_tts_started()
        await asyncio.sleep(0.01)
        ttfb = tel.mark_tts_first_audio()
        assert ttfb is not None and ttfb >= 5.0

        e2e = tel.mark_agent_playback_started()
        assert e2e is not None and e2e >= 15.0
        await tel.record_event("agent_playback_started", {"e2e_ms": e2e})

        summary = tel.summary()
        assert summary["sample_count"] == 1
        assert summary["e2e_p50_ms"] == e2e
        assert summary["e2e_p95_ms"] == e2e
        assert len(published) == 2

    asyncio.run(run())

"""Unit tests for monotonic telemetry, SDK metric binding, and p50/p95 calculations."""

import asyncio
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from agent.telemetry import SessionTelemetry, compute_percentile


def test_compute_percentile_empty_single_and_multiple():
    assert compute_percentile([], 50) is None
    assert compute_percentile([], 95) is None
    assert compute_percentile([420.0], 50) == 420.0
    assert compute_percentile([420.0], 95) == 420.0

    samples = [500.0, 600.0, 700.0, 800.0, 900.0, 1000.0, 1100.0, 1200.0, 1300.0, 1400.0]
    assert compute_percentile(samples, 50) == 950.0
    assert compute_percentile(samples, 95) == 1355.0


def test_session_telemetry_stage_percentiles_missing_and_interrupted_turns():
    published: list[dict] = []

    async def fake_publisher(payload: dict) -> None:
        published.append(payload)

    async def run() -> None:
        tel = SessionTelemetry(
            stt_model="deepgram/flux-general-multi (multi)",
            llm_model="google/gemma-4-31b-it",
            tts_model="inworld/inworld-tts-2 (Meher)",
            publisher=fake_publisher,
        )

        # Turn 1: Complete normal turn via SDK metrics + speech_id binding
        t1 = tel.start_new_turn()
        tel.bind_speech_id("speech_1")
        tel.mark_user_speech_ended()
        tel.record_eou_metrics("speech_1", transcription_delay_s=0.12, end_of_utterance_delay_s=0.50)
        tel.record_llm_metrics("speech_1", ttft_s=0.31, cancelled=False)
        tel.record_tts_metrics("speech_1", ttfb_s=0.18, cancelled=False)
        tel.mark_tool_started()
        await asyncio.sleep(0.005)
        tel.mark_tool_completed()
        tel.mark_agent_playback_started()

        # Turn 2: Missing tool & missing EOT (must NOT be counted as 0)
        t2 = tel.start_new_turn()
        tel.bind_speech_id("speech_2")
        tel.mark_user_speech_ended()
        tel.record_llm_metrics("speech_2", ttft_s=0.45, cancelled=False)
        tel.record_tts_metrics("speech_2", ttfb_s=0.24, cancelled=False)
        tel.mark_agent_playback_started()

        # Turn 3: Interrupted turn (excluded from normal E2E, included in interruption_cancellation)
        t3 = tel.start_new_turn()
        tel.bind_speech_id("speech_3")
        tel.mark_user_speech_ended()
        tel.mark_agent_playback_started()
        tel.mark_interruption_detected()
        await asyncio.sleep(0.005)
        tel.mark_generation_cancelled()

        # Cancelled LLM metric on speech_3 must not overwrite or pollute llm_ttft
        assert tel.record_llm_metrics("speech_3", ttft_s=9.99, cancelled=True) is None

        # Cross-turn association: late EOUMetrics for speech_1 must update t1, not t3
        tel.record_eou_metrics("speech_1", transcription_delay_s=0.15, end_of_utterance_delay_s=0.52)
        assert t1.stt_delay_ms == 150.0
        assert t1.eot_delay_ms == 520.0
        assert t3.stt_delay_ms is None

        # No double-counting: fallback mark_llm_first_token must not overwrite SDK ttft
        tel._llm_started_mono = 0.0
        assert t2.llm_ttft_ms == 450.0

        summary = tel.summary()
        metrics_map = summary["metrics"]

        assert metrics_map["stt"]["count"] == 1
        assert metrics_map["stt"]["p50_ms"] == 150.0
        assert metrics_map["stt"]["p95_ms"] == 150.0

        assert metrics_map["eot"]["count"] == 1
        assert metrics_map["eot"]["p50_ms"] == 520.0

        assert metrics_map["llm_ttft"]["count"] == 2
        assert metrics_map["llm_ttft"]["p50_ms"] == 380.0
        assert metrics_map["llm_ttft"]["p95_ms"] == 443.0

        assert metrics_map["tts_ttfb"]["count"] == 2
        assert metrics_map["tts_ttfb"]["p50_ms"] == 210.0

        assert metrics_map["tool_duration"]["count"] == 1
        assert metrics_map["e2e"]["count"] == 2  # t3 excluded because interrupted=True
        assert metrics_map["interruption_cancellation"]["count"] == 1

        exported = json.loads(tel.export_json())
        assert exported["summary"]["metrics"]["llm_ttft"]["samples_ms"] == [310.0, 450.0]

    asyncio.run(run())

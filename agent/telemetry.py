"""Monotonic-clock telemetry, turn latency tracking, and percentile calculations."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
import json
import math
import re
import time
from typing import Any, Awaitable, Callable


def redact_pii(value: str) -> str:
    """Mask phone-like digit sequences (7+ digits) so public telemetry logs never store phone numbers."""
    return re.sub(r"\b(?:\+?\d[\d\s-]{5,}\d)\b", "[REDACTED_PHONE]", value)


def compute_percentile(values: list[float], percentile: float) -> float | None:
    """Compute percentile from actual samples using linear interpolation. Returns None if empty."""
    if not values:
        return None
    sorted_vals = sorted(values)
    if len(sorted_vals) == 1:
        return round(sorted_vals[0], 2)
    rank = (percentile / 100.0) * (len(sorted_vals) - 1)
    low = math.floor(rank)
    high = math.ceil(rank)
    if low == high:
        return round(sorted_vals[low], 2)
    frac = rank - low
    return round(sorted_vals[low] + frac * (sorted_vals[high] - sorted_vals[low]), 2)


def metric_stats(values: list[float]) -> dict[str, Any]:
    """Compute sample count, p50, p95, and raw samples for a single metric."""
    rounded = [round(v, 2) for v in values]
    return {
        "count": len(rounded),
        "p50_ms": compute_percentile(rounded, 50),
        "p95_ms": compute_percentile(rounded, 95),
        "samples_ms": rounded,
    }


@dataclass
class TurnTrace:
    turn_id: int
    started_monotonic: float
    speech_id: str | None = None
    user_transcript: str = ""
    detected_language: str = "en"
    agent_text: str = ""
    stt_delay_ms: float | None = None
    eot_delay_ms: float | None = None
    llm_ttft_ms: float | None = None
    tts_ttfb_ms: float | None = None
    tool_call_ms: float | None = None
    e2e_ms: float | None = None
    interrupted: bool = False
    interruption_cancel_ms: float | None = None
    completed: bool = False


@dataclass
class TelemetryEvent:
    event_type: str
    timestamp_ms: float  # ms since session start (monotonic)
    turn_id: int | None = None
    details: dict[str, Any] = field(default_factory=dict)


class SessionTelemetry:
    """Collects pipeline events and computes real p50/p95 latencies using a monotonic clock."""

    def __init__(
        self,
        stt_model: str,
        llm_model: str,
        tts_model: str,
        publisher: Callable[[dict[str, Any]], Awaitable[None]] | None = None,
    ) -> None:
        self.stt_model = stt_model
        self.llm_model = llm_model
        self.tts_model = tts_model
        self._publisher = publisher
        self._session_start = time.monotonic()
        self.events: list[TelemetryEvent] = []
        self.turns: list[TurnTrace] = []
        self._current_turn: TurnTrace | None = None
        self._speech_id_to_turn: dict[str, TurnTrace] = {}
        self._turn_counter = 0
        self._speech_ended_mono: float | None = None
        self._llm_started_mono: float | None = None
        self._tts_started_mono: float | None = None
        self._tool_started_mono: float | None = None
        self._interrupt_started_mono: float | None = None

    def elapsed_ms(self) -> float:
        return round((time.monotonic() - self._session_start) * 1000.0, 2)

    def start_new_turn(self) -> TurnTrace:
        self._turn_counter += 1
        turn = TurnTrace(turn_id=self._turn_counter, started_monotonic=time.monotonic())
        self.turns.append(turn)
        self._current_turn = turn
        self._speech_ended_mono = None
        self._llm_started_mono = None
        self._tts_started_mono = None
        self._tool_started_mono = None
        return turn

    @property
    def current_turn(self) -> TurnTrace:
        if self._current_turn is None:
            return self.start_new_turn()
        return self._current_turn

    def bind_speech_id(self, speech_id: str | None) -> None:
        if not speech_id:
            return
        turn = self.current_turn
        turn.speech_id = speech_id
        self._speech_id_to_turn[speech_id] = turn

    def turn_for_speech_id(self, speech_id: str | None) -> TurnTrace:
        if speech_id and speech_id in self._speech_id_to_turn:
            return self._speech_id_to_turn[speech_id]
        return self.current_turn

    def mark_user_speech_ended(self) -> None:
        self._speech_ended_mono = time.monotonic()

    def mark_stt_finalized(self) -> float | None:
        """Fallback monotonic STT finalization delay from speech-end if EOUMetrics is unavailable."""
        if self._speech_ended_mono is None:
            return None
        turn = self.current_turn
        if turn.stt_delay_ms is not None:
            return turn.stt_delay_ms
        delay = round((time.monotonic() - self._speech_ended_mono) * 1000.0, 2)
        turn.stt_delay_ms = delay
        return delay

    def mark_llm_started(self) -> None:
        self._llm_started_mono = time.monotonic()

    def mark_llm_first_token(self) -> float | None:
        if self._llm_started_mono is None:
            return None
        turn = self.current_turn
        if turn.llm_ttft_ms is not None:
            return turn.llm_ttft_ms
        ttft = round((time.monotonic() - self._llm_started_mono) * 1000.0, 2)
        turn.llm_ttft_ms = ttft
        return ttft

    def mark_tts_started(self) -> None:
        self._tts_started_mono = time.monotonic()

    def mark_tts_first_audio(self) -> float | None:
        if self._tts_started_mono is None:
            return None
        turn = self.current_turn
        if turn.tts_ttfb_ms is not None:
            return turn.tts_ttfb_ms
        ttfb = round((time.monotonic() - self._tts_started_mono) * 1000.0, 2)
        turn.tts_ttfb_ms = ttfb
        return ttfb

    def mark_agent_playback_started(self) -> float | None:
        """Measure server-observed speech-end to agent-speaking state transition (not browser speaker output)."""
        if self._speech_ended_mono is None:
            return None
        turn = self.current_turn
        if turn.e2e_ms is None:
            turn.e2e_ms = round((time.monotonic() - self._speech_ended_mono) * 1000.0, 2)
        turn.completed = True
        return turn.e2e_ms

    def record_eou_metrics(
        self,
        speech_id: str | None,
        transcription_delay_s: float | None,
        end_of_utterance_delay_s: float | None,
    ) -> TurnTrace:
        turn = self.turn_for_speech_id(speech_id)
        if transcription_delay_s is not None and transcription_delay_s >= 0:
            turn.stt_delay_ms = round(float(transcription_delay_s) * 1000.0, 2)
        if end_of_utterance_delay_s is not None and end_of_utterance_delay_s >= 0:
            turn.eot_delay_ms = round(float(end_of_utterance_delay_s) * 1000.0, 2)
        return turn

    def record_llm_metrics(
        self,
        speech_id: str | None,
        ttft_s: float | None,
        cancelled: bool = False,
    ) -> TurnTrace | None:
        if cancelled or ttft_s is None or ttft_s < 0:
            return None
        turn = self.turn_for_speech_id(speech_id)
        if turn.llm_ttft_ms is None:
            turn.llm_ttft_ms = round(float(ttft_s) * 1000.0, 2)
        return turn

    def record_tts_metrics(
        self,
        speech_id: str | None,
        ttfb_s: float | None,
        cancelled: bool = False,
    ) -> TurnTrace | None:
        if cancelled or ttfb_s is None or ttfb_s < 0:
            return None
        turn = self.turn_for_speech_id(speech_id)
        if turn.tts_ttfb_ms is None:
            turn.tts_ttfb_ms = round(float(ttfb_s) * 1000.0, 2)
        return turn

    def mark_tool_started(self) -> None:
        self._tool_started_mono = time.monotonic()

    def mark_tool_completed(self) -> float | None:
        if self._tool_started_mono is None:
            return None
        dur = round((time.monotonic() - self._tool_started_mono) * 1000.0, 2)
        prev = self.current_turn.tool_call_ms or 0.0
        self.current_turn.tool_call_ms = round(prev + dur, 2)
        self._tool_started_mono = None
        return dur

    def mark_interruption_detected(self) -> None:
        self._interrupt_started_mono = time.monotonic()
        self.current_turn.interrupted = True

    def mark_generation_cancelled(self) -> float | None:
        if self._interrupt_started_mono is None:
            return None
        dur = round((time.monotonic() - self._interrupt_started_mono) * 1000.0, 2)
        self.current_turn.interruption_cancel_ms = dur
        self._interrupt_started_mono = None
        return dur

    async def record_event(
        self,
        event_type: str,
        details: dict[str, Any] | None = None,
        turn_id: int | None = None,
    ) -> TelemetryEvent:
        details = dict(details or {})
        if is_final := details.get("text"):
            details = {**details, "text": redact_pii(str(is_final))}
        if "patient_name" in details:
            details = {**details, "patient_name": "[REDACTED_NAME]"}
        if "appointment" in details and isinstance(details["appointment"], dict):
            appt = dict(details["appointment"])
            if "phone" in appt:
                appt["phone"] = "[REDACTED_PHONE]"
            if "patient_name" in appt:
                appt["patient_name"] = "[REDACTED_NAME]"
            details = {**details, "appointment": appt}
        evt = TelemetryEvent(
            event_type=event_type,
            timestamp_ms=self.elapsed_ms(),
            turn_id=turn_id if turn_id is not None else (self._current_turn.turn_id if self._current_turn else None),
            details=details,
        )
        self.events.append(evt)
        if self._publisher is not None:
            await self._publisher(
                {
                    "kind": "telemetry_snapshot",
                    "event": asdict(evt),
                    "summary": self.summary(),
                }
            )
        return evt

    def summary(self) -> dict[str, Any]:
        # Exclude interrupted turns from normal completed E2E latency samples
        e2e_samples = [
            t.e2e_ms
            for t in self.turns
            if t.completed and not t.interrupted and t.e2e_ms is not None
        ]
        stt_samples = [t.stt_delay_ms for t in self.turns if t.stt_delay_ms is not None]
        eot_samples = [t.eot_delay_ms for t in self.turns if t.eot_delay_ms is not None]
        llm_samples = [t.llm_ttft_ms for t in self.turns if t.llm_ttft_ms is not None]
        tts_samples = [t.tts_ttfb_ms for t in self.turns if t.tts_ttfb_ms is not None]
        tool_samples = [t.tool_call_ms for t in self.turns if t.tool_call_ms is not None]
        cancel_samples = [
            t.interruption_cancel_ms
            for t in self.turns
            if t.interruption_cancel_ms is not None
        ]

        metrics_map = {
            "stt": metric_stats(stt_samples),
            "eot": metric_stats(eot_samples),
            "llm_ttft": metric_stats(llm_samples),
            "tts_ttfb": metric_stats(tts_samples),
            "tool_duration": metric_stats(tool_samples),
            "e2e": metric_stats(e2e_samples),
            "interruption_cancellation": metric_stats(cancel_samples),
        }

        return {
            "models": {
                "stt": self.stt_model,
                "llm": self.llm_model,
                "tts": self.tts_model,
            },
            "sample_count": metrics_map["e2e"]["count"],
            "e2e_p50_ms": metrics_map["e2e"]["p50_ms"],
            "e2e_p95_ms": metrics_map["e2e"]["p95_ms"],
            "stt_p50_ms": metrics_map["stt"]["p50_ms"],
            "eot_p50_ms": metrics_map["eot"]["p50_ms"],
            "llm_ttft_p50_ms": metrics_map["llm_ttft"]["p50_ms"],
            "tts_ttfb_p50_ms": metrics_map["tts_ttfb"]["p50_ms"],
            "tool_call_p50_ms": metrics_map["tool_duration"]["p50_ms"],
            "interruption_cancel_p50_ms": metrics_map["interruption_cancellation"]["p50_ms"],
            "metrics": metrics_map,
            "turns": [
                {
                    **asdict(t),
                    "user_transcript": redact_pii(t.user_transcript),
                    "agent_text": redact_pii(t.agent_text),
                }
                for t in self.turns[-50:]
            ],
        }

    def export_json(self) -> str:
        return json.dumps(
            {
                "summary": self.summary(),
                "events": [asdict(e) for e in self.events],
            },
            indent=2,
        )

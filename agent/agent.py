"""LiveKit Agents entrypoint for Northstar Medical Centre Voice Engineering Lab."""

from __future__ import annotations

import asyncio
import json
import logging
import sys
from pathlib import Path
from typing import Any

# Ensure repository root is on sys.path so canonical `agent.*` imports work
# whether run as `python agent/agent.py` or `python -m agent.agent`
ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from livekit.agents import (  # noqa: E402
    AgentServer,
    AgentSession,
    JobContext,
    JobProcess,
    TurnHandlingOptions,
    cli,
    inference,
    metrics,
)
from livekit.plugins import silero  # noqa: E402

from agent.agents.receptionist import ReceptionistAgent  # noqa: E402
from agent.config import load_config  # noqa: E402
from agent.telemetry import SessionTelemetry  # noqa: E402
from agent.tools.clinic_store import ClinicStore  # noqa: E402

logger = logging.getLogger("voice-engineering-lab")
logging.basicConfig(level=logging.INFO)

server = AgentServer()


def prewarm(proc: JobProcess) -> None:
    """Preload Silero VAD model once per worker process to eliminate cold-start latency."""
    proc.userdata["vad"] = silero.VAD.load()


server.setup_fnc = prewarm


@server.rtc_session(agent_name="northstar-receptionist")
async def entrypoint(ctx: JobContext) -> None:
    cfg = load_config()
    store = ClinicStore()

    async def publish_telemetry(payload: dict[str, Any]) -> None:
        try:
            encoded = json.dumps(payload).encode("utf-8")
            await ctx.room.local_participant.publish_data(
                encoded,
                reliable=True,
                topic="telemetry",
            )
        except Exception as exc:  # pragma: no cover - defensive during room teardown
            logger.debug("Telemetry publish skipped: %s", exc)

    telemetry = SessionTelemetry(
        stt_model=f"{cfg.stt_model} ({cfg.stt_language})",
        llm_model=cfg.llm_model,
        tts_model=f"{cfg.tts_model} ({cfg.tts_voice})",
        publisher=publish_telemetry,
    )

    vad = ctx.proc.userdata.get("vad") or silero.VAD.load()

    turn_detection_mode = (
        "stt" if cfg.turn_detection == "stt" else inference.TurnDetector()
    )

    tts_kwargs: dict[str, Any] = {"model": cfg.tts_model, "voice": cfg.tts_voice}
    if cfg.tts_language:
        tts_kwargs["language"] = cfg.tts_language

    stt_kwargs: dict[str, Any] = {
        "model": cfg.stt_model,
        "language": cfg.stt_language,
    }
    if cfg.stt_model.startswith("deepgram/flux"):
        stt_kwargs["extra_kwargs"] = {
            "keyterm": [
                "Northstar",
                "Cardiology",
                "Dermatology",
                "General Medicine",
                "Dr. Sharma",
                "Dr. Mehta",
                "Dr. Roy",
                "appointment",
            ],
            "detect_language": True,
            "language_hint": ["en", "hi"],
        }

    session = AgentSession(
        vad=vad,
        stt=inference.STT(**stt_kwargs),
        llm=inference.LLM(model=cfg.llm_model),
        tts=inference.TTS(**tts_kwargs),
        turn_handling=TurnHandlingOptions(
            turn_detection=turn_detection_mode,
            endpointing={
                "mode": "fixed",
                "min_delay": cfg.min_endpointing_delay,
                "max_delay": cfg.max_endpointing_delay,
            },
            interruption={
                "enabled": True,
                "mode": cfg.interruption_mode,  # "adaptive" or "vad"
                "min_duration": cfg.min_interruption_duration,
                "resume_false_interruption": cfg.resume_false_interruption,
                "backchannel_boundary": cfg.backchannel_boundary,
            },
            preemptive_generation={
                "enabled": True,
                "preemptive_tts": cfg.preemptive_tts,
            },
        ),
    )

    def spawn(coro: Any) -> None:
        asyncio.create_task(coro)

    @session.on("user_state_changed")
    def on_user_state_changed(ev: Any) -> None:
        new_state = getattr(ev, "new_state", None)
        if new_state == "speaking":
            telemetry.start_new_turn()
            spawn(telemetry.record_event("user_speech_started"))
        elif new_state == "listening":
            telemetry.mark_user_speech_ended()
            spawn(telemetry.record_event("user_turn_confirmed"))

    @session.on("user_input_transcribed")
    def on_user_input_transcribed(ev: Any) -> None:
        transcript = getattr(ev, "transcript", "")
        is_final = bool(getattr(ev, "is_final", False))
        language = getattr(ev, "language", None) or "en"
        turn = telemetry.current_turn
        turn.detected_language = language
        if is_final:
            turn.user_transcript = transcript
            stt_ms = telemetry.mark_stt_finalized()
            spawn(
                telemetry.record_event(
                    "final_transcript_received",
                    {
                        "text": transcript,
                        "language": language,
                        **({"stt_delay_ms": stt_ms} if stt_ms is not None else {}),
                    },
                )
            )
        else:
            spawn(
                telemetry.record_event(
                    "partial_transcript_received",
                    {"text": transcript, "language": language},
                )
            )

    @session.on("agent_state_changed")
    def on_agent_state_changed(ev: Any) -> None:
        new_state = getattr(ev, "new_state", None)
        if new_state == "thinking":
            telemetry.mark_llm_started()
            spawn(telemetry.record_event("llm_generation_started"))
        elif new_state == "speaking":
            e2e = telemetry.mark_agent_playback_started()
            spawn(telemetry.record_event("agent_playback_started", {"e2e_ms": e2e}))
        elif new_state == "listening" and getattr(ev, "old_state", None) == "speaking":
            spawn(telemetry.record_event("agent_playback_finished"))

    @session.on("overlapping_speech")
    def on_overlapping_speech(ev: Any) -> None:
        telemetry.mark_interruption_detected()
        spawn(
            telemetry.record_event(
                "interruption_detected",
                {"is_interruption": getattr(ev, "is_interruption", True)},
            )
        )

    @session.on("agent_false_interruption")
    def on_false_interruption(ev: Any) -> None:
        spawn(
            telemetry.record_event(
                "turn_resumed",
                {"resumed": getattr(ev, "resumed", True)},
            )
        )

    @session.on("speech_created")
    def on_speech_created(ev: Any) -> None:
        # Bind speech_id to current turn and track cancellation on interruption
        handle = getattr(ev, "speech_handle", None)
        if handle is not None:
            telemetry.bind_speech_id(getattr(handle, "id", None))
            def _on_done(done_handle: Any) -> None:
                if getattr(done_handle, "interrupted", False):
                    cancel_ms = telemetry.mark_generation_cancelled()
                    spawn(
                        telemetry.record_event(
                            "generation_cancelled",
                            {"interruption_cancel_ms": cancel_ms},
                        )
                    )

            handle.add_done_callback(_on_done)

    @session.on("metrics_collected")
    def on_metrics_collected(ev: Any) -> None:
        m = getattr(ev, "metrics", None)
        if m is None:
            return
        if isinstance(m, metrics.EOUMetrics):
            turn = telemetry.record_eou_metrics(
                m.speech_id,
                m.transcription_delay,
                m.end_of_utterance_delay,
            )
            spawn(
                telemetry.record_event(
                    "eou_metrics_collected",
                    {
                        "stt_delay_ms": turn.stt_delay_ms,
                        "eot_delay_ms": turn.eot_delay_ms,
                    },
                    turn_id=turn.turn_id,
                )
            )
        elif isinstance(m, metrics.LLMMetrics):
            turn = telemetry.record_llm_metrics(m.speech_id, m.ttft, m.cancelled)
            if turn is not None:
                spawn(
                    telemetry.record_event(
                        "llm_first_token",
                        {"llm_ttft_ms": turn.llm_ttft_ms},
                        turn_id=turn.turn_id,
                    )
                )
        elif isinstance(m, metrics.TTSMetrics):
            turn = telemetry.record_tts_metrics(m.speech_id, m.ttfb, m.cancelled)
            if turn is not None:
                spawn(
                    telemetry.record_event(
                        "first_audio_received",
                        {"tts_ttfb_ms": turn.tts_ttfb_ms},
                        turn_id=turn.turn_id,
                    )
                )

    @session.on("conversation_item_added")
    def on_conversation_item_added(ev: Any) -> None:
        item = getattr(ev, "item", None)
        if item is None:
            return
        item_metrics = getattr(item, "metrics", None)
        if isinstance(item_metrics, dict):
            turn = telemetry.current_turn
            if turn.llm_ttft_ms is None and item_metrics.get("llm_node_ttft") is not None:
                turn.llm_ttft_ms = round(float(item_metrics["llm_node_ttft"]) * 1000.0, 2)
            if turn.tts_ttfb_ms is None and item_metrics.get("tts_node_ttfb") is not None:
                turn.tts_ttfb_ms = round(float(item_metrics["tts_node_ttfb"]) * 1000.0, 2)
            if turn.e2e_ms is None and item_metrics.get("e2e_latency") is not None:
                turn.e2e_ms = round(float(item_metrics["e2e_latency"]) * 1000.0, 2)
                turn.completed = True

    @session.on("error")
    def on_error(ev: Any) -> None:
        err = getattr(ev, "error", ev)
        logger.error("AgentSession error: %s", err)
        spawn(telemetry.record_event("provider_error", {"error": str(err)}))

    @session.on("close")
    def on_close(ev: Any) -> None:
        spawn(telemetry.record_event("session_ended"))
        summary = telemetry.summary()
        out_dir = ROOT_DIR / "telemetry_runs"
        out_dir.mkdir(exist_ok=True)
        (out_dir / "latest_session.json").write_text(
            telemetry.export_json(), encoding="utf-8"
        )
        logger.info("Session closed. Telemetry summary: %s", json.dumps(summary))

    async def on_tool_event(event_type: str, details: dict[str, Any]) -> None:
        if event_type == "tool_call_started":
            telemetry.mark_tool_started()
        elif event_type == "tool_call_completed":
            dur = telemetry.mark_tool_completed()
            details = {**details, "duration_ms": dur}
        await telemetry.record_event(event_type, details)

    await telemetry.record_event("session_started", {"room": ctx.room.name})

    agent = ReceptionistAgent(store=store, on_tool_event=on_tool_event)
    await session.start(room=ctx.room, agent=agent)
    await session.generate_reply(
        instructions=(
            "Greet the caller warmly on behalf of Northstar Medical Centre in one short sentence, "
            "and ask how you can help them today."
        )
    )


if __name__ == "__main__":
    cli.run_app(server)

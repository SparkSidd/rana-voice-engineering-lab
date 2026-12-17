"""Offline configuration and SDK compatibility smoke tests (no live credentials required)."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "agent"))

from livekit.agents import FunctionTool, TurnHandlingOptions, inference  # noqa: E402

from agent.agents.receptionist import ReceptionistAgent  # noqa: E402
from agent.config import ENDPOINTING_PROFILES, load_config  # noqa: E402
from tools.clinic_store import ClinicStore  # noqa: E402


def test_default_config_values(monkeypatch):
    monkeypatch.delenv("AGENT_STT_MODEL", raising=False)
    monkeypatch.delenv("AGENT_STT_LANGUAGE", raising=False)
    monkeypatch.delenv("AGENT_LLM_MODEL", raising=False)
    monkeypatch.delenv("AGENT_TTS_MODEL", raising=False)
    monkeypatch.delenv("AGENT_TTS_VOICE", raising=False)
    monkeypatch.delenv("AGENT_TURN_DETECTION", raising=False)

    cfg = load_config()
    assert cfg.stt_model == "deepgram/flux-general-multi"
    assert cfg.stt_language == "multi"
    assert cfg.llm_model == "google/gemma-4-31b-it"
    assert cfg.tts_model == "inworld/inworld-tts-2"
    assert cfg.tts_voice == "Meher"
    assert cfg.tts_language is None
    assert cfg.turn_detection == "stt"
    assert cfg.endpointing_profile == "conservative"
    assert cfg.min_endpointing_delay == 0.5
    assert ENDPOINTING_PROFILES == {"conservative": 0.5, "fast": 0.2}
    assert cfg.interruption_mode == "adaptive"
    assert cfg.backchannel_boundary == (1.0, 1.0)
    assert cfg.preemptive_tts is False
    assert cfg.resume_false_interruption is True


def test_endpointing_fast_comparison_profile(monkeypatch):
    monkeypatch.delenv("AGENT_MIN_ENDPOINTING_DELAY", raising=False)
    monkeypatch.setenv("AGENT_ENDPOINTING_PROFILE", "fast")
    cfg = load_config()
    assert cfg.endpointing_profile == "fast"
    assert cfg.min_endpointing_delay == 0.2


def test_livekit_inference_and_turn_handling_construct_offline(monkeypatch):
    # Use an in-memory dummy key only to validate SDK class construction without network calls
    monkeypatch.setenv("LIVEKIT_API_KEY", "offline_test_key_with_32_bytes_min_len")
    monkeypatch.setenv("LIVEKIT_API_SECRET", "offline_test_secret_with_32_bytes_min")

    cfg = load_config()
    stt = inference.STT(
        model=cfg.stt_model,
        language=cfg.stt_language,
        extra_kwargs={
            "keyterm": ["Northstar", "Cardiology", "Dr. Sharma"],
            "detect_language": True,
            "language_hint": ["en", "hi"],
        },
    )
    llm = inference.LLM(model=cfg.llm_model)
    tts = inference.TTS(model=cfg.tts_model, voice=cfg.tts_voice)
    turn_handling = TurnHandlingOptions(
        turn_detection="stt",
        endpointing={
            "mode": "fixed",
            "min_delay": cfg.min_endpointing_delay,
            "max_delay": cfg.max_endpointing_delay,
        },
        interruption={
            "enabled": True,
            "mode": cfg.interruption_mode,
            "min_duration": cfg.min_interruption_duration,
            "resume_false_interruption": cfg.resume_false_interruption,
            "backchannel_boundary": cfg.backchannel_boundary,
        },
        preemptive_generation={
            "enabled": True,
            "preemptive_tts": cfg.preemptive_tts,
        },
    )

    assert stt.model == "deepgram/flux-general-multi"
    assert stt._opts.language == "multi"
    assert llm.model == "google/gemma-4-31b-it"
    assert tts.model == "inworld/inworld-tts-2"
    assert turn_handling["turn_detection"] == "stt"


def test_receptionist_agent_registers_tools():
    store = ClinicStore()
    agent = ReceptionistAgent(store=store)
    tool_names = {t.info.name for t in agent.tools if isinstance(t, FunctionTool)}
    assert tool_names == {
        "get_departments",
        "check_availability",
        "create_appointment",
        "get_clinic_information",
        "escalate_to_staff",
    }

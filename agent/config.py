"""Configuration layer for the Northstar Medical Centre voice agent."""

from __future__ import annotations

from dataclasses import dataclass
import os
from typing import Literal
from dotenv import load_dotenv

load_dotenv()


ENDPOINTING_PROFILES: dict[str, float] = {
    "conservative": 0.5,
    "fast": 0.2,
}


@dataclass(frozen=True)
class AgentConfig:
    livekit_url: str
    livekit_api_key: str
    livekit_api_secret: str
    stt_model: str
    stt_language: str
    llm_model: str
    tts_model: str
    tts_voice: str
    tts_language: str | None
    turn_detection: str
    endpointing_profile: str
    min_endpointing_delay: float
    max_endpointing_delay: float
    min_interruption_duration: float
    interruption_mode: Literal["adaptive", "vad"]
    backchannel_boundary: tuple[float, float]
    preemptive_tts: bool
    resume_false_interruption: bool


def load_config() -> AgentConfig:
    """Load configuration from environment variables with safe, documented defaults."""
    profile = os.getenv("AGENT_ENDPOINTING_PROFILE", "conservative").strip().lower()
    default_min_delay = ENDPOINTING_PROFILES.get(profile, 0.5)
    min_delay_env = os.getenv("AGENT_MIN_ENDPOINTING_DELAY")
    min_delay = float(min_delay_env) if min_delay_env else default_min_delay
    tts_lang = os.getenv("AGENT_TTS_LANGUAGE", "").strip() or None

    raw_interruption_mode = os.getenv("AGENT_INTERRUPTION_MODE", "adaptive").strip().lower()
    interruption_mode: Literal["adaptive", "vad"] = (
        "vad" if raw_interruption_mode == "vad" else "adaptive"
    )

    return AgentConfig(
        livekit_url=os.getenv("LIVEKIT_URL", ""),
        livekit_api_key=os.getenv("LIVEKIT_API_KEY", ""),
        livekit_api_secret=os.getenv("LIVEKIT_API_SECRET", ""),
        stt_model=os.getenv("AGENT_STT_MODEL", "deepgram/flux-general-multi"),
        stt_language=os.getenv("AGENT_STT_LANGUAGE", "multi"),
        llm_model=os.getenv("AGENT_LLM_MODEL", "google/gemma-4-31b-it"),
        tts_model=os.getenv("AGENT_TTS_MODEL", "inworld/inworld-tts-2"),
        tts_voice=os.getenv("AGENT_TTS_VOICE", "Meher"),
        tts_language=tts_lang,
        turn_detection=os.getenv("AGENT_TURN_DETECTION", "stt"),
        endpointing_profile=profile if profile in ENDPOINTING_PROFILES else "conservative",
        min_endpointing_delay=min_delay,
        max_endpointing_delay=float(os.getenv("AGENT_MAX_ENDPOINTING_DELAY", "3.0")),
        min_interruption_duration=float(os.getenv("AGENT_MIN_INTERRUPTION_DURATION", "0.5")),
        interruption_mode=interruption_mode,
        backchannel_boundary=(
            float(os.getenv("AGENT_BACKCHANNEL_START_SEC", "1.0")),
            float(os.getenv("AGENT_BACKCHANNEL_END_SEC", "1.0")),
        ),
        preemptive_tts=os.getenv("AGENT_PREEMPTIVE_TTS", "false").lower() == "true",
        resume_false_interruption=os.getenv("AGENT_RESUME_FALSE_INTERRUPTION", "true").lower() == "true",
    )

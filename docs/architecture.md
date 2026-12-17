# System Architecture — Voice Engineering Lab

## Overview

Voice Engineering Lab implements a **cascaded streaming voice pipeline** for a fictional clinic receptionist (**Northstar Medical Centre**) using LiveKit WebRTC, LiveKit Agents (Python), and React + TypeScript.

```mermaid
flowchart LR
    U["Caller Browser Microphone"] -->|"WebRTC Audio (Opus)"| LK["LiveKit Cloud Room"]
    LK -->|"Audio Frames"| STT["Streaming STT<br/>(Deepgram Flux Multilingual)"]
    STT -->|"Partial / Final / EOT"| TD["Turn Detection & Endpointing<br/>(LiveKit TurnDetector + Silero VAD)"]
    TD -->|"Confirmed / Preemptive Turn"| LLM["Streaming LLM<br/>(google/gemma-4-31b-it)"]
    LLM -->|"Tool Calls"| TOOLS["Deterministic Clinic Tools<br/>(ClinicStore)"]
    TOOLS -->|"JSON Result"| LLM
    LLM -->|"Token / Phrase Stream"| TTS["Streaming TTS<br/>(inworld/inworld-tts-2)"]
    TTS -->|"Audio Frames"| LK
    LK -->|"WebRTC Audio Playback"| SPK["Caller Browser Speaker"]
    LK -.->|"Data Channel (topic: telemetry)"| UI["Engineering Trace UI"]
```

## Key Pipeline Stages

1. **Browser Transport (`frontend/src/components/LiveConversation.tsx`)**:
   - Connects via `@livekit/components-react` (`<LiveKitRoom>`, `<RoomAudioRenderer>`, `useVoiceAssistant`).
   - Requests a short-lived, room-scoped JWT from the server-side token endpoint (`frontend/api/token.ts` or `frontend/dev-token-server.mjs`). `LIVEKIT_API_SECRET` never leaves the server.

2. **Streaming STT & Turn Detection (`agent/agent.py`)**:
   - Uses `inference.STT(model="deepgram/flux-general", language="multi")` (configurable to `deepgram/flux-general-multi` or `deepgram/nova-3` with `language="multi"`).
   - Configured with `TurnHandlingOptions`:
     - **End-of-turn detection (`turn_detection="stt"`)**: Uses Deepgram Flux's native acoustic and semantic end-of-speech / end-of-turn detection as the single turn-completion strategy, avoiding a second competing turn detector.
     - **Endpointing (`mode="fixed"`, `min_delay=0.5`, `max_delay=3.0`)**: Applied after the STT end-of-speech signal (`0.2s` `"fast"` comparison profile also prepared in `agent/config.py`).
     - **Voice Activity Detection (`silero.VAD`)**: Detects speech presence/onset and serves as fallback during turn-boundary cooldowns or when adaptive interruption is unavailable.
     - **Adaptive interruption (`mode="adaptive"`, `min_duration=0.5`)**: Acoustic interruption classifier intended to distinguish intentional barge-in from brief acknowledgements; `min_words` is left at default (`0`) so single-word corrections ("No", "Friday", "Stop") are not blocked. (Runtime behavior requires live audio verification.)
     - **Turn-boundary cooldown (`backchannel_boundary=(1.0, 1.0)`)**: Suppresses adaptive interruption during the first 1.0s (falling back to VAD) and preserves late transcripts in the final 1.0s of an agent turn. It is a turn-boundary cooldown window, not a lexical classifier for words like "okay" or "uh-huh".
     - **False-interruption recovery (`resume_false_interruption=True`)**: Resumes agent speech if an apparent interruption resolves as brief noise.
     - **Preemptive generation (`enabled=True`, `preemptive_tts=False`)**: Allows speculative LLM drafting while holding TTS until turn confirmation to prevent stale audio leakage.

3. **LLM & Deterministic Tools (`agent/agents/receptionist.py`, `agent/tools/`)**:
   - Uses `inference.LLM(model="google/gemma-4-31b-it")` with `@function_tool` wrappers around pure deterministic Python functions (`get_departments`, `check_availability`, `create_appointment`, `get_clinic_information`, `escalate_to_staff`).
   - Booking logic is completely decoupled from LLM prompting and enforces validation, idempotency, conflict checks, and simulated failure handling.

4. **Streaming TTS**:
   - Uses `inference.TTS(model="inworld/inworld-tts-2", voice="Meher")` for bilingual English/Hindi/Hinglish speech output (`Ashley` preserved as the English-only baseline).

5. **Observability (`agent/telemetry.py`)**:
   - Uses `time.monotonic()` on the agent server to measure turn stages and publish `telemetry_snapshot` events over the LiveKit data channel (`topic="telemetry"`) to the Engineering Trace view.

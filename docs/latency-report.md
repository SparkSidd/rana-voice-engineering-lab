# Latency Report — Voice Engineering Lab

## Test Setup & Configuration

- **STT**: `deepgram/flux-general` (`language="multi"`)
- **LLM**: `google/gemma-4-31b-it`
- **TTS**: `inworld/inworld-tts-2` (`voice="Meher"` bilingual Indian-accent default; `Ashley` English baseline)
- **Turn Handling**: `turn_detection="stt"` (Deepgram Flux native EOT + Silero VAD), `min_endpointing_delay=0.5s`, `max_endpointing_delay=3.0s`, `min_interruption_duration=0.5s`, `interruption_mode="adaptive"`, `backchannel_boundary=(1.0, 1.0)`, `resume_false_interruption=True`, `preemptive_tts=False`
- **Clock Domain**: Server-side `time.monotonic()` in `agent/telemetry.py` (never mixes browser and server clocks).
- **Target E2E Latency Goal**: ~1000 ms (user stops speaking → first audible assistant response).

## Measured Results

| Metric | Sample Count (`n`) | p50 | p95 | Status |
| --- | --- | --- | --- | --- |
| End-to-End (E2E) | 0 | `N/A` | `N/A` | Pending live LiveKit Cloud credentials |
| STT Delay | 0 | `N/A` | `N/A` | Pending live LiveKit Cloud credentials |
| End-of-Turn (EOT) | 0 | `N/A` | `N/A` | Pending live LiveKit Cloud credentials |
| LLM TTFT | 0 | `N/A` | `N/A` | Pending live LiveKit Cloud credentials |
| TTS TTFB | 0 | `N/A` | `N/A` | Pending live LiveKit Cloud credentials |
| Tool Call Duration | 0 | `N/A` | `N/A` | Pending live LiveKit Cloud credentials |
| Interruption Cancel | 0 | `N/A` | `N/A` | Pending live LiveKit Cloud credentials |

> **Honest Reporting Note**: No live LiveKit Cloud / Inference credentials (`LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`) were configured in the build environment. Per project measurement rules, `N/A` is reported instead of fabricated or estimated numbers.

## Endpointing Comparison Protocol (Prepared)

Two fixed endpointing profiles are configured in `agent/config.py` (`ENDPOINTING_PROFILES`):
- **`conservative` (default)**: `min_delay=0.5s`, `max_delay=3.0s`
- **`fast` (comparison)**: `min_delay=0.2s`, `max_delay=3.0s` (`AGENT_ENDPOINTING_PROFILE=fast`)

When live credentials are available, test both profiles against identical utterances and compare:
1. End-of-speech to first audible response (E2E latency).
2. Premature turn completion rate.
3. Missing words at sentence boundaries.
4. False interruption rate.

The production default (`0.5s`) will only be lowered to `0.2s` if live audio evidence shows reliability is preserved.

## How to Collect Real p50 / p95 Measurements

1. Configure `.env` with valid LiveKit Cloud credentials.
2. Start the agent (`python agent/agent.py dev`) and frontend (`npm run token-server` + `npm run dev`).
3. Conduct ~30 real bilingual turns across English, Hindi, Hinglish, and barge-in interruptions.
4. Inspect the **Engineering Trace** tab in the UI or export `SessionTelemetry.export_json()` at session end to record actual p50/p95 values.

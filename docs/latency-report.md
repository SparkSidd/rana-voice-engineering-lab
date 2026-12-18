# Latency Report — Voice Engineering Lab

## Test Setup & Configuration

- **STT**: `deepgram/flux-general-multi` (`language="multi"`)
- **LLM**: `google/gemma-4-31b-it`
- **TTS**: `inworld/inworld-tts-2` (`voice="Meher"` bilingual Indian-accent default; `Ashley` English baseline)
- **Turn Handling**: `turn_detection="stt"` (Deepgram Flux native EOT + Silero VAD), `min_endpointing_delay=0.5s`, `max_endpointing_delay=3.0s`, `min_interruption_duration=0.5s`, `interruption_mode="adaptive"`, `backchannel_boundary=(1.0, 1.0)`, `resume_false_interruption=True`, `preemptive_tts=False`
- **Clock Domain**: Server-side `time.monotonic()` in `agent/telemetry.py` and LiveKit SDK `metrics_collected` events (`EOUMetrics`, `LLMMetrics`, `TTSMetrics`) bound by `speech_id` (never mixes browser and server clocks).
- **Target E2E Latency Goal**: ~1000 ms (goal, not an achieved measurement).

## Exact Metric Semantics

| Metric | Start Event | End Event | Measurement Domain |
| --- | --- | --- | --- |
| **STT** | User stops speaking | Final transcript / `EOUMetrics.transcription_delay` | Server / SDK |
| **EOT** | End-of-speech detected | Turn confirmed / `EOUMetrics.end_of_utterance_delay` | Server / SDK |
| **LLM TTFT** | LLM request started | First LLM token (`LLMMetrics.ttft`, non-cancelled) | Server / SDK |
| **TTS TTFB** | TTS synthesis started | First audio chunk (`TTSMetrics.ttfb`, non-cancelled) | Server / SDK |
| **Tool duration** | `@function_tool` invoked | Tool JSON returned (`time.monotonic()`) | Server |
| **E2E** | User stops speaking | Server-observed `agent_state_changed` → `speaking` (or SDK `e2e_latency`) | Server (excludes interrupted turns; not browser speaker output) |
| **Interruption cancellation** | `overlapping_speech` detected | `SpeechHandle` done with `interrupted=True` | Server (`time.monotonic()`) |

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

## One-Page Engineering Note: Targeting ~1-Second Response Latency

### 1. Where Latency Accumulates in a Cascaded Voice Pipeline
End-to-end latency (user stops speaking → first audible assistant audio) is the sum of sequential waiting plus streaming overlap:
- **End-of-Turn (EOT) + Endpointing (`min_delay`)**: Deepgram Flux detects acoustic/semantic end-of-speech, after which `TurnHandlingOptions` waits `min_delay` (currently `0.5s`) before committing the turn.
- **LLM Time-to-First-Token (TTFT)**: `google/gemma-4-31b-it` processes the system prompt, conversation history, and tool schemas before emitting the first token.
- **Tool-Call Round-Trip (when triggered)**: `check_availability` / `create_appointment` execute in-memory (<5 ms), but require a second LLM pass to verbalize the JSON result.
- **TTS Time-to-First-Byte (TTFB)**: `inworld/inworld-tts-2` synthesizes the first audio chunk once a phrase boundary arrives.

### 2. What to Optimize First (Highest ROI)
1. **Endpointing `min_delay` (`0.5s` → `0.2s` via `AGENT_ENDPOINTING_PROFILE=fast`)**: Saves ~300 ms on every turn immediately, provided live testing shows no increase in premature turn cut-offs or missed sentence-final words.
2. **TTS Flash Benchmark (`inworld/inworld-tts-2` → `inworld/inworld-tts-2-flash`)**: Reduces TTS TTFB while preserving Hindi Tier 1 pronunciation.
3. **Prompt & Context Discipline**: Keep `RECEPTIONIST_INSTRUCTIONS` concise and cap conversation history if calls grow long so LLM TTFT stays flat.

### 3. Preemptive Generation & Endpointing Trade-Offs
- **Preemptive LLM (`enabled=True`)** starts drafting a reply on early EOT signals and cancels cheaply if the user resumes speaking, trimming perceived LLM TTFT without risking audio artifacts.
- **Preemptive TTS (`preemptive_tts=False`)** remains disabled by default because cancelling speculative audio frames mid-flight risks leaking stale audio into the WebRTC room. It should only be enabled after live barge-in testing proves clean cancellation.
- **Faster Endpointing Trade-off**: Lowering `min_delay` below `0.5s` cuts E2E latency directly, but increases false turn completions when callers pause mid-sentence (especially in bilingual Hindi-English code-switching).

## How to Collect Real p50 / p95 Measurements

1. Configure `.env` with valid LiveKit Cloud credentials.
2. Start the agent (`python agent/agent.py dev`) and frontend (`npm run token-server` + `npm run dev`).
3. Conduct ~30 real bilingual turns across English, Hindi, Hinglish, and barge-in interruptions.
4. Inspect the **Engineering Trace** tab in the UI or export `SessionTelemetry.export_json()` at session end to record actual p50/p95 values.

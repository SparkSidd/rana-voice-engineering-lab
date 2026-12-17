# Engineering Decisions & Trade-Offs

## 1. Cascaded Streaming Pipeline vs. Speech-to-Speech
- **Decision**: Cascaded streaming (`Deepgram Flux -> Gemma 4 31B -> Inworld TTS-2`) via LiveKit Agents.
- **Why**: Gives explicit stage-level observability (STT delay, EOT, LLM TTFT, TTS TTFB), deterministic `@function_tool` execution with strict confirmation gates, and independent provider swappability for Indian languages.

## 2. LiveKit WebRTC vs. Custom WebSocket Audio Server
- **Decision**: LiveKit Cloud + `@livekit/components-react`.
- **Why**: Handles Opus encoding, jitter buffering, NAT traversal, echo cancellation, and audio track lifecycle out of the box, avoiding fragile custom WebSocket audio plumbing.

## 3. Preemptive LLM Generation On, Preemptive TTS Off (Initially)
- **Decision**: Enable preemptive LLM generation while keeping `preemptive_tts=False` initially.
- **Why**: Speculative LLM tokens can be cancelled cheaply on `TurnResumed` / interruption, whereas speculative TTS risks leaking stale audio frames into the room if cancellation races with playback.

## 4. Deterministic In-Memory `ClinicStore` Decoupled from Agent Prompting
- **Decision**: All slot schedules, validation, idempotency, and failure simulation live in `agent/tools/clinic_store.py`.
- **Why**: Prevents LLM hallucination of doctor schedules or false booking confirmations, and enables fast, repeatable unit tests (`pytest`) independent of external APIs.

## 5. Server-Side Monotonic Clock Telemetry
- **Decision**: Compute all durations using `time.monotonic()` on the Python agent and stream snapshots over LiveKit's data channel.
- **Why**: Avoids clock-skew errors from mixing browser `Date.now()` and server timestamps, and guarantees `p50`/`p95` are computed strictly from completed-turn samples rather than summed stage medians.

## 6. Turn Detection, Backchannel Cooldown, and `min_words=0`
- **Decision**: Use `turn_detection="stt"` with Deepgram Flux, `mode="adaptive"` interruption, `backchannel_boundary=(1.0, 1.0)`, `resume_false_interruption=True`, and keep `min_words` at default `0`.
- **Why**:
  - `turn_detection="stt"` avoids running a second competing turn detector alongside Flux's native end-of-turn model.
  - `backchannel_boundary=(1.0, 1.0)` is a turn-boundary cooldown window (VAD fallback in the first 1.0s; transcript preservation in the last 1.0s), **not** a lexical classifier for words like "okay" or "uh-huh".
  - Keeping `min_words=0` ensures legitimate one-word corrections ("No", "Friday", "Stop") are never dropped.

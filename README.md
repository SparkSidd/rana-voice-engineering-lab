# Voice Engineering Lab — Clinic Receptionist

Real-time multilingual voice agent — independent engineering prototype prepared for RANA AI assessment.

- **Public Demo URL**: https://rana-voice-engineering-lab.vercel.app (protected by server-side `RANA_DEMO_ACCESS_CODE`; obtain the demo code from the candidate)
- **LiveKit Cloud Agent**: `northstar-receptionist` (`CA_zG8B2Km6xhcT`, region `ap-south`)

## What This Project Demonstrates

- **Cascaded Streaming Voice Pipeline**: LiveKit WebRTC → Streaming STT (`deepgram/flux-general`, `multi`) → Streaming LLM (`google/gemma-4-31b-it`) → Streaming TTS (`inworld/inworld-tts-2`, voice `Meher`) → Browser playback.
- **Natural Turn-Taking & Barge-In**: LiveKit `TurnHandlingOptions` with Flux-native `turn_detection="stt"`, Silero VAD, adaptive interruption (`min_duration=0.5s`, `backchannel_boundary=(1.0, 1.0)` turn-boundary cooldown, `resume_false_interruption=True`), and preemptive LLM generation (`preemptive_tts=False` by default to avoid stale audio leaks).
- **Bilingual English / Hindi / Hinglish Support**: Mid-call language switching without restarting the session.
- **Deterministic Booking Tools**: Decoupled in-memory `ClinicStore` for **Northstar Medical Centre** (Dr. Sharma — Cardiology, Dr. Mehta — General Medicine, Dr. Roy — Dermatology) with validation, idempotency, conflict checks, and staff escalation.
- **Monotonic Latency Telemetry**: Real-time `time.monotonic()` instrumentation streaming `telemetry_snapshot` events to the **Engineering Trace** UI (`p50`, `p95`, sample counts, stage latencies, and event timeline).

## Repository Structure

```text
├── agent/
│   ├── agent.py              # LiveKit Agents entrypoint & session lifecycle
│   ├── config.py             # Environment-based model & turn-handling config
│   ├── telemetry.py          # Monotonic clock latency & percentile tracker
│   ├── requirements.txt
│   ├── agents/
│   │   └── receptionist.py   # Bilingual receptionist instructions & @function_tool wrappers
│   └── tools/
│       ├── clinic_store.py   # Deterministic slot store, normalization, idempotency
│       ├── booking.py        # get_departments, check_availability, create_appointment
│       ├── clinic_info.py    # get_clinic_information
│       └── escalation.py     # escalate_to_staff
├── frontend/
│   ├── api/token.ts          # Vercel serverless LiveKit token endpoint
│   ├── dev-token-server.mjs  # Local dev token server (port 8787)
│   └── src/
│       ├── App.tsx
│       └── components/       # LiveConversation, EngineeringTrace, EvaluationView
├── tests/
│   ├── test_booking.py       # Deterministic booking, Hindi dates, idempotency, failure tests
│   └── test_telemetry.py     # Monotonic telemetry & percentile tests
├── docs/
│   ├── architecture.md
│   ├── latency-report.md
│   ├── evaluation-report.md
│   └── engineering-decisions.md
└── .env.example
```

## Setup Instructions

1. **Copy environment template**:
   ```bash
   cp .env.example .env
   ```
   Fill in `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, and `VITE_LIVEKIT_URL`.

2. **Python Agent**:
   ```bash
   cd agent
   .venv\Scripts\python.exe -m pip install -r requirements-dev.txt
   .venv\Scripts\python.exe agent.py dev
   ```

3. **Frontend + Local Token Server**:
   ```bash
   cd frontend
   npm install
   npm run token-server   # Terminal 1 (port 8787)
   npm run dev            # Terminal 2 (port 5173)
   ```

## Deployment Checklist

### 1. LiveKit Cloud (Voice Agent)
- Install LiveKit CLI (`lk`) and authenticate:
  ```powershell
  lk cloud auth
  lk project list
  ```
- Create/register and deploy the agent from the repository root (uses `Dockerfile`, `.dockerignore`, and `livekit.toml`):
  ```powershell
  lk agent create
  lk agent update-secrets --secrets-file agent/.env
  lk agent deploy
  lk agent status
  ```

### 2. Vercel (Frontend + `/api/token` Serverless Function)
- Import repository in Vercel with **Root Directory** set to `frontend`.
- Configure **server-side** environment variables in Vercel (never use `VITE_` for API keys or secrets):
  - `LIVEKIT_URL` (`wss://your-project.livekit.cloud`)
  - `LIVEKIT_API_KEY`
  - `LIVEKIT_API_SECRET`
  - `RANA_DEMO_ACCESS_CODE` (shared server-side demo access code)
- Deploy (`vercel --prod` or Git integration). `frontend/vercel.json` preserves `/api/token` and SPA routing.

## Running Tests

```bash
agent\.venv\Scripts\python.exe -m pytest tests/ -v
cd frontend && npm test && npm run build
```

## Test & Measurement Honesty

- **Executed & Passing**: `tests/test_booking.py`, `tests/test_config.py`, and `tests/test_telemetry.py` (12/12 tests passing), plus `frontend` TypeScript check and Vite production build (`tsc -b && vite build`).
- **Pending Live Credentials**: Live WebRTC audio sessions, end-to-end p50/p95 latency measurements, mid-call audio switching, and live barge-in audio tests require valid `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` credentials.

## Known Limitations & Future Improvements

- Browser WebRTC demonstration only (does not validate PSTN/SIP telephony).
- In-memory `ClinicStore` resets when the agent process restarts; a production system would use a transactional database.
- `preemptive_tts` is disabled by default until verified against stale audio leakage on the target deployment region.

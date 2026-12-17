import type { EvaluationScenario } from '../types/telemetry';

export const EVALUATION_SCENARIOS: EvaluationScenario[] = [
  {
    id: 'TEST-01',
    title: 'Basic English Booking',
    category: 'Booking Flow',
    status: 'passed',
    verificationType: 'Unit + Tool Logic',
    prompt: '"Hi, I want to book an appointment with a cardiologist."',
    expectedOutcome:
      'Resolve Cardiology (Dr. Sharma), check deterministic availability, collect name/phone, confirm explicitly, return NMC-* reference.',
    actualOutcome:
      'Deterministic tool chain verified via pytest; live browser speech run pending LiveKit credentials.',
    toolResult: 'create_appointment -> ok=true, reference_id=NMC-*',
    latencyMs: null,
  },
  {
    id: 'TEST-02',
    title: 'Hindi Conversation',
    category: 'Multilingual',
    status: 'passed',
    verificationType: 'Unit + Tool Logic',
    prompt: '"Mujhe kal cardiologist se appointment leni hai."',
    expectedOutcome:
      'Parse "kal" as tomorrow, check Cardiology slots, respond naturally in Hindi.',
    actualOutcome:
      'Relative Hindi date/time parsing ("aaj", "kal", "shaam") verified in pytest; live STT/TTS Hindi audio pending credentials.',
    toolResult: 'check_availability("cardiologist", "kal") -> ok=true',
    latencyMs: null,
  },
  {
    id: 'TEST-03',
    title: 'Mid-Call Language Switching',
    category: 'Code-Switching',
    status: 'pending_live_audio',
    verificationType: 'Live Audio Session',
    prompt: 'English -> Hindi ("Aaj shaam ka koi slot available hai?") -> English ("Actually, Friday would be better.")',
    expectedOutcome:
      'Retain conversational state without restarting session; switch STT/LLM/TTS language smoothly.',
    actualOutcome:
      'Prompt and multilingual Deepgram Flux + Inworld TTS-2 configuration implemented; requires live browser audio run.',
    latencyMs: null,
  },
  {
    id: 'TEST-04',
    title: 'True Barge-In',
    category: 'Interruption',
    status: 'pending_live_audio',
    verificationType: 'Live Audio Session',
    prompt: 'Interrupt long assistant response with "Actually, Friday chahiye."',
    expectedOutcome:
      'Old audio stops, stale LLM/TTS generation cancelled, new Friday preference incorporated.',
    actualOutcome:
      'Adaptive/VAD interruption + TurnHandlingOptions + telemetry cancellation hooks wired; requires live audio run.',
    latencyMs: null,
  },
  {
    id: 'TEST-05',
    title: 'Backchannel Tolerance',
    category: 'Turn-Taking',
    status: 'pending_live_audio',
    verificationType: 'Live Audio Session',
    prompt: 'Say "okay" or "uh-huh" while assistant is speaking.',
    expectedOutcome:
      'Assistant does not unnecessarily stop speaking; resume_false_interruption recovers brief noise.',
    actualOutcome:
      'Configured min_interruption_duration=0.5s and resume_false_interruption=True; requires live audio run.',
    latencyMs: null,
  },
  {
    id: 'TEST-06',
    title: 'Missing Information',
    category: 'Slot Filling',
    status: 'passed',
    verificationType: 'Unit + Tool Logic',
    prompt: 'Provide incomplete patient details (missing/invalid phone or name).',
    expectedOutcome:
      'Validation rejects incomplete payload and asks only for missing field.',
    actualOutcome:
      'Verified INVALID_PHONE and INVALID_PATIENT_NAME validation errors in pytest.',
    toolResult: 'create_appointment -> ok=false, error_code=INVALID_PHONE',
    latencyMs: null,
  },
  {
    id: 'TEST-07',
    title: 'Unavailable Appointment',
    category: 'Conflict Handling',
    status: 'passed',
    verificationType: 'Unit + Tool Logic',
    prompt: 'Request pre-booked Cardiology slot (10:00 tomorrow) or Sunday.',
    expectedOutcome:
      'Tool reports unavailable and returns open alternatives; no false confirmation.',
    actualOutcome:
      'Verified SLOT_UNAVAILABLE and CLINIC_CLOSED responses with available_slots list in pytest.',
    toolResult: 'create_appointment -> ok=false, error_code=SLOT_UNAVAILABLE',
    latencyMs: null,
  },
  {
    id: 'TEST-08',
    title: 'Tool Failure & Escalation',
    category: 'Reliability',
    status: 'passed',
    verificationType: 'Unit + Tool Logic',
    prompt: 'Simulate booking service error (simulate_booking_failure=True).',
    expectedOutcome:
      'No false success message; clear recovery or escalate_to_staff ticket.',
    actualOutcome:
      'Verified BOOKING_SERVICE_UNAVAILABLE and escalate_to_staff ESC-* ticket creation in pytest.',
    toolResult: 'escalate_to_staff -> ok=true, ticket_id=ESC-*',
    latencyMs: null,
  },
  {
    id: 'TEST-09',
    title: 'Numbers and Proper Names',
    category: 'Confirmation',
    status: 'passed',
    verificationType: 'Unit + Tool Logic',
    prompt: 'Normalize formatted phone "+91 98765-43210" and 12h/24h time "2:00 PM".',
    expectedOutcome:
      'Correctly normalize and read back details; idempotent replay prevents duplicate booking.',
    actualOutcome:
      'Verified phone/time normalization and idempotent_replay=True in pytest.',
    toolResult: 'create_appointment -> idempotent_replay=true',
    latencyMs: null,
  },
  {
    id: 'TEST-10',
    title: 'Long Pause and Noisy Input',
    category: 'Endpointing',
    status: 'pending_live_audio',
    verificationType: 'Live Audio Session',
    prompt: 'Silence, background noise, and brief pauses mid-utterance.',
    expectedOutcome:
      'Sensible endpointing (0.5s–3.0s) without premature cut-offs or random filler.',
    actualOutcome:
      'TurnHandlingOptions endpointing bounds configured; requires live browser audio run.',
    latencyMs: null,
  },
];

export type AgentPipelineState =
  | 'disconnected'
  | 'connecting'
  | 'initializing'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'interrupted';

export interface TurnTrace {
  turn_id: number;
  user_transcript: string;
  detected_language: string;
  agent_text: string;
  stt_delay_ms: number | null;
  eot_delay_ms: number | null;
  llm_ttft_ms: number | null;
  tts_ttfb_ms: number | null;
  tool_call_ms: number | null;
  e2e_ms: number | null;
  interrupted: boolean;
  interruption_cancel_ms: number | null;
  completed: boolean;
}

export interface TelemetryEvent {
  event_type: string;
  timestamp_ms: number;
  turn_id: number | null;
  details: Record<string, unknown>;
}

export interface MetricStageStats {
  count: number;
  p50_ms: number | null;
  p95_ms: number | null;
  samples_ms: number[];
}

export interface TelemetrySummary {
  models: {
    stt: string;
    llm: string;
    tts: string;
  };
  sample_count: number;
  e2e_p50_ms: number | null;
  e2e_p95_ms: number | null;
  stt_p50_ms: number | null;
  eot_p50_ms: number | null;
  llm_ttft_p50_ms: number | null;
  tts_ttfb_p50_ms: number | null;
  tool_call_p50_ms: number | null;
  interruption_cancel_p50_ms: number | null;
  metrics?: {
    stt: MetricStageStats;
    eot: MetricStageStats;
    llm_ttft: MetricStageStats;
    tts_ttfb: MetricStageStats;
    tool_duration: MetricStageStats;
    e2e: MetricStageStats;
    interruption_cancellation: MetricStageStats;
  };
  turns: TurnTrace[];
}

export interface BookingDetails {
  reference_id: string;
  patient_name: string;
  phone: string;
  department: string;
  doctor: string;
  date: string;
  time: string;
}

export interface TranscriptEntry {
  id: string;
  speaker: 'patient' | 'receptionist' | 'system';
  text: string;
  timestamp: string;
  language?: string;
  isFinal?: boolean;
}

export interface EvaluationScenario {
  id: string;
  title: string;
  category: string;
  status: 'passed' | 'failed' | 'pending_live_audio';
  verificationType: 'Unit + Tool Logic' | 'Live Audio Session';
  prompt: string;
  expectedOutcome: string;
  actualOutcome: string;
  toolResult?: string;
  latencyMs: number | null;
  notes?: string;
}

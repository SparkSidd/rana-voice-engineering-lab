import React, { useCallback, useState } from 'react';
import { Activity, FlaskConical, Mic } from 'lucide-react';
import { LiveConversation } from './components/LiveConversation';
import { EngineeringTrace } from './components/EngineeringTrace';
import { EvaluationView } from './components/EvaluationView';
import { EVALUATION_SCENARIOS } from './data/evaluationScenarios';
import type {
  AgentPipelineState,
  BookingDetails,
  TelemetryEvent,
  TelemetrySummary,
  TranscriptEntry,
} from './types/telemetry';

type TabKey = 'live' | 'trace' | 'evaluation';

const EMPTY_STAGE = { count: 0, p50_ms: null, p95_ms: null, samples_ms: [] };

const INITIAL_SUMMARY: TelemetrySummary = {
  models: {
    stt: 'deepgram/flux-general-multi (multi)',
    llm: 'google/gemma-4-31b-it',
    tts: 'inworld/inworld-tts-2 (Meher)',
  },
  sample_count: 0,
  e2e_p50_ms: null,
  e2e_p95_ms: null,
  stt_p50_ms: null,
  eot_p50_ms: null,
  llm_ttft_p50_ms: null,
  tts_ttfb_p50_ms: null,
  tool_call_p50_ms: null,
  interruption_cancel_p50_ms: null,
  metrics: {
    stt: EMPTY_STAGE,
    eot: EMPTY_STAGE,
    llm_ttft: EMPTY_STAGE,
    tts_ttfb: EMPTY_STAGE,
    tool_duration: EMPTY_STAGE,
    e2e: EMPTY_STAGE,
    interruption_cancellation: EMPTY_STAGE,
  },
  turns: [],
};

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('live');
  const [agentState, setAgentState] = useState<AgentPipelineState>('disconnected');
  const [detectedLanguage, setDetectedLanguage] = useState<string>('en / hi');
  const [transcripts, setTranscripts] = useState<TranscriptEntry[]>([]);
  const [booking, setBooking] = useState<BookingDetails | null>(null);
  const [summary, setSummary] = useState<TelemetrySummary>(INITIAL_SUMMARY);
  const [events, setEvents] = useState<TelemetryEvent[]>([]);

  const handleAddTranscript = useCallback((entry: TranscriptEntry) => {
    setTranscripts((prev) => {
      if (prev.some((p) => p.id === entry.id)) return prev;
      return [...prev, entry];
    });
  }, []);

  const handleTelemetryUpdate = useCallback(
    (event: TelemetryEvent, nextSummary: TelemetrySummary) => {
      setEvents((prev) => [...prev.slice(-199), event]);
      setSummary(nextSummary);
    },
    []
  );

  return (
    <div className="min-h-screen bg-[#0d0f11] text-[#e6eaee] flex flex-col">
      {/* Top Engineering Header */}
      <header className="border-b border-zinc-800/90 bg-[#111417]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="inline-block w-2 h-2 rounded-full bg-emerald-500" />
              <h1 className="text-base sm:text-lg font-semibold tracking-wider text-zinc-100 uppercase">
                VOICE ENGINEERING LAB
              </h1>
              <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-zinc-800/80 text-zinc-300 border border-zinc-700/60">
                WebRTC + LiveKit Agents
              </span>
            </div>
            <p className="text-xs text-zinc-400 mt-1">
              Real-time multilingual voice agent — independent engineering prototype prepared for
              RANA AI assessment.
            </p>
          </div>

          <nav className="flex items-center gap-1.5 bg-[#0d0f11] p-1 rounded-lg border border-zinc-800">
            <TabButton
              active={activeTab === 'live'}
              onClick={() => setActiveTab('live')}
              icon={<Mic className="w-3.5 h-3.5" />}
              label="Live Conversation"
            />
            <TabButton
              active={activeTab === 'trace'}
              onClick={() => setActiveTab('trace')}
              icon={<Activity className="w-3.5 h-3.5" />}
              label="Engineering Trace"
            />
            <TabButton
              active={activeTab === 'evaluation'}
              onClick={() => setActiveTab('evaluation')}
              icon={<FlaskConical className="w-3.5 h-3.5" />}
              label="Evaluation"
            />
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {activeTab === 'live' && (
          <LiveConversation
            agentState={agentState}
            setAgentState={setAgentState}
            detectedLanguage={detectedLanguage}
            setDetectedLanguage={setDetectedLanguage}
            transcripts={transcripts}
            onAddTranscript={handleAddTranscript}
            booking={booking}
            onBookingConfirmed={setBooking}
            onTelemetryUpdate={handleTelemetryUpdate}
          />
        )}

        {activeTab === 'trace' && (
          <EngineeringTrace
            agentState={agentState}
            detectedLanguage={detectedLanguage}
            summary={summary}
            events={events}
          />
        )}

        {activeTab === 'evaluation' && <EvaluationView scenarios={EVALUATION_SCENARIOS} />}
      </main>
    </div>
  );
}

const TabButton: React.FC<{
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}> = ({ active, onClick, icon, label }) => (
  <button
    type="button"
    onClick={onClick}
    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
      active
        ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40'
        : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
    }`}
  >
    {icon}
    {label}
  </button>
);

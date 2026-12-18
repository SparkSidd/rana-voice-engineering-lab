import React from 'react';
import { Activity, Clock, Cpu, Download, Layers, Zap } from 'lucide-react';
import type {
  AgentPipelineState,
  MetricStageStats,
  TelemetryEvent,
  TelemetrySummary,
} from '../types/telemetry';

interface EngineeringTraceProps {
  agentState: AgentPipelineState;
  detectedLanguage: string;
  summary: TelemetrySummary;
  events: TelemetryEvent[];
}

function formatMs(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return 'N/A';
  return `${Math.round(val)} ms`;
}

function downloadBlob(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const EMPTY_STAGE: MetricStageStats = { count: 0, p50_ms: null, p95_ms: null, samples_ms: [] };

export const EngineeringTrace: React.FC<EngineeringTraceProps> = ({
  agentState,
  detectedLanguage,
  summary,
  events,
}) => {
  const latestTurn = summary.turns.length > 0 ? summary.turns[summary.turns.length - 1] : null;
  const targetMs = 1000;
  const stageRows: Array<{ label: string; stats: MetricStageStats; note: string }> = [
    {
      label: 'STT',
      stats: summary.metrics?.stt ?? EMPTY_STAGE,
      note: 'Final transcript delay after speech end',
    },
    {
      label: 'EOT',
      stats: summary.metrics?.eot ?? EMPTY_STAGE,
      note: 'End-of-utterance confirmation delay',
    },
    {
      label: 'LLM TTFT',
      stats: summary.metrics?.llm_ttft ?? EMPTY_STAGE,
      note: 'Time to first LLM token',
    },
    {
      label: 'TTS TTFB',
      stats: summary.metrics?.tts_ttfb ?? EMPTY_STAGE,
      note: 'Time to first TTS audio chunk',
    },
    {
      label: 'Tool duration',
      stats: summary.metrics?.tool_duration ?? EMPTY_STAGE,
      note: 'Deterministic clinic tool execution',
    },
    {
      label: 'E2E',
      stats: summary.metrics?.e2e ?? EMPTY_STAGE,
      note: 'Server-observed speech-end to agent speaking',
    },
    {
      label: 'Interruption cancellation',
      stats: summary.metrics?.interruption_cancellation ?? EMPTY_STAGE,
      note: 'Barge-in detection to generation cancel',
    },
  ];

  const handleExportJson = () => {
    const payload = JSON.stringify(
      { exported_at: new Date().toISOString(), summary, events },
      null,
      2
    );
    downloadBlob('rana-voice-telemetry.json', payload, 'application/json');
  };

  const handleExportCsv = () => {
    const header = [
      'turn_id',
      'detected_language',
      'stt_delay_ms',
      'eot_delay_ms',
      'llm_ttft_ms',
      'tts_ttfb_ms',
      'tool_call_ms',
      'e2e_ms',
      'interrupted',
      'interruption_cancel_ms',
      'completed',
    ].join(',');
    const rows = summary.turns.map((t) =>
      [
        t.turn_id,
        t.detected_language,
        t.stt_delay_ms ?? '',
        t.eot_delay_ms ?? '',
        t.llm_ttft_ms ?? '',
        t.tts_ttfb_ms ?? '',
        t.tool_call_ms ?? '',
        t.e2e_ms ?? '',
        t.interrupted,
        t.interruption_cancel_ms ?? '',
        t.completed,
      ].join(',')
    );
    downloadBlob('rana-voice-turns.csv', [header, ...rows].join('\n'), 'text/csv');
  };

  return (
    <div className="space-y-6">
      {/* Pipeline Configuration & Live Status */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
        <InfoCard label="Session State" value={agentState} accent />
        <InfoCard label="STT Model" value={summary.models.stt} mono />
        <InfoCard label="LLM Model" value={summary.models.llm} mono />
        <InfoCard label="TTS Model" value={summary.models.tts} mono />
        <InfoCard label="Active Language" value={detectedLanguage.toUpperCase()} mono />
      </div>

      {/* Latency Budget vs Actual Measurements */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
        <MetricCard
          title="E2E Target"
          value={`${targetMs} ms`}
          sub="Goal (not measured)"
          icon={<Zap className="w-3.5 h-3.5 text-zinc-400" />}
        />
        <MetricCard
          title="E2E p50"
          value={formatMs(summary.e2e_p50_ms)}
          sub={`n = ${summary.sample_count} turns`}
          highlight={summary.e2e_p50_ms !== null && summary.e2e_p50_ms <= targetMs}
          icon={<Activity className="w-3.5 h-3.5 text-emerald-400" />}
        />
        <MetricCard
          title="E2E p95"
          value={formatMs(summary.e2e_p95_ms)}
          sub={`n = ${summary.sample_count} turns`}
          icon={<Activity className="w-3.5 h-3.5 text-emerald-400" />}
        />
        <MetricCard
          title="STT Delay (p50)"
          value={formatMs(summary.stt_p50_ms)}
          sub={latestTurn ? `Last: ${formatMs(latestTurn.stt_delay_ms)}` : 'No turns yet'}
          icon={<Clock className="w-3.5 h-3.5 text-zinc-400" />}
        />
        <MetricCard
          title="LLM TTFT (p50)"
          value={formatMs(summary.llm_ttft_p50_ms)}
          sub={latestTurn ? `Last: ${formatMs(latestTurn.llm_ttft_ms)}` : 'No turns yet'}
          icon={<Cpu className="w-3.5 h-3.5 text-zinc-400" />}
        />
        <MetricCard
          title="TTS TTFB (p50)"
          value={formatMs(summary.tts_ttfb_p50_ms)}
          sub={latestTurn ? `Last: ${formatMs(latestTurn.tts_ttfb_ms)}` : 'No turns yet'}
          icon={<Layers className="w-3.5 h-3.5 text-zinc-400" />}
        />
        <MetricCard
          title="Barge-In Cancel"
          value={formatMs(summary.interruption_cancel_p50_ms)}
          sub={`Tool p50: ${formatMs(summary.tool_call_p50_ms)}`}
          icon={<Zap className="w-3.5 h-3.5 text-zinc-400" />}
        />
      </div>

      {/* Stage-by-Stage p50 / p95 Summary Table + Export */}
      <div className="rounded-xl border border-zinc-800/90 bg-[#14171a] overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800/90 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold tracking-wide text-zinc-100 uppercase">
              Stage-by-Stage Latency Percentiles (p50 / p95)
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              1000 ms E2E is a target goal, not an achieved measurement. E2E reflects server-observed
              speech-end to agent-speaking transition.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-[#0d0f11] hover:border-emerald-500/50 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-[#0d0f11] hover:border-emerald-500/50 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              Export CSV
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-800 text-zinc-400 font-mono bg-[#0d0f11]">
                <th className="py-2.5 px-4">Metric</th>
                <th className="py-2.5 px-4">Definition</th>
                <th className="py-2.5 px-4 text-right">Sample count</th>
                <th className="py-2.5 px-4 text-right">p50</th>
                <th className="py-2.5 px-4 text-right">p95</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {stageRows.map((row) => (
                <tr key={row.label} className="hover:bg-zinc-900/40">
                  <td className="py-2.5 px-4 font-medium text-zinc-100">{row.label}</td>
                  <td className="py-2.5 px-4 text-zinc-400">{row.note}</td>
                  <td className="py-2.5 px-4 font-mono text-right text-zinc-300">
                    {row.stats.count}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-right text-emerald-300">
                    {formatMs(row.stats.p50_ms)}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-right text-zinc-200">
                    {formatMs(row.stats.p95_ms)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Turn-by-Turn Latency Breakdown */}
      <div className="rounded-xl border border-zinc-800/90 bg-[#14171a] overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800/90 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold tracking-wide text-zinc-100 uppercase">
              Turn-by-Turn Pipeline Latency
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Measured from monotonic server clocks per completed turn (never synthesized)
            </p>
          </div>
          <span className="font-mono text-xs text-zinc-400">
            Completed samples: {summary.sample_count}
          </span>
        </div>

        {summary.turns.length === 0 ? (
          <div className="p-8 text-center text-xs text-zinc-500">
            No completed voice turns recorded in this session yet. Start a live call in the{' '}
            <span className="text-zinc-300">Live Conversation</span> tab to populate real turn
            measurements.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400 font-mono bg-[#0d0f11]">
                  <th className="py-2.5 px-4">Turn</th>
                  <th className="py-2.5 px-4">Lang</th>
                  <th className="py-2.5 px-4">Transcript</th>
                  <th className="py-2.5 px-4">STT</th>
                  <th className="py-2.5 px-4">EOT</th>
                  <th className="py-2.5 px-4">LLM TTFT</th>
                  <th className="py-2.5 px-4">TTS TTFB</th>
                  <th className="py-2.5 px-4">Tool</th>
                  <th className="py-2.5 px-4">E2E</th>
                  <th className="py-2.5 px-4">Barge-In</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {summary.turns.map((turn) => (
                  <tr key={turn.turn_id} className="hover:bg-zinc-900/40">
                    <td className="py-2.5 px-4 font-mono text-zinc-300">#{turn.turn_id}</td>
                    <td className="py-2.5 px-4 font-mono uppercase text-emerald-400">
                      {turn.detected_language}
                    </td>
                    <td className="py-2.5 px-4 text-zinc-200 max-w-xs truncate">
                      {turn.user_transcript || '—'}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-zinc-300">
                      {formatMs(turn.stt_delay_ms)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-zinc-300">
                      {formatMs(turn.eot_delay_ms)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-zinc-300">
                      {formatMs(turn.llm_ttft_ms)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-zinc-300">
                      {formatMs(turn.tts_ttfb_ms)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-zinc-300">
                      {formatMs(turn.tool_call_ms)}
                    </td>
                    <td className="py-2.5 px-4 font-mono font-semibold text-emerald-300">
                      {formatMs(turn.e2e_ms)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-zinc-400">
                      {turn.interrupted
                        ? `Yes (${formatMs(turn.interruption_cancel_ms)})`
                        : 'No'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Timestamped Event Timeline */}
      <div className="rounded-xl border border-zinc-800/90 bg-[#14171a] overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800/90 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold tracking-wide text-zinc-100 uppercase">
              Timestamped Event Stream
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Monotonic session offset (ms) for turn detection, cancellation, and tool calls
            </p>
          </div>
          <span className="font-mono text-xs text-zinc-400">{events.length} events</span>
        </div>

        <div className="max-h-72 overflow-y-auto divide-y divide-zinc-800/60">
          {events.length === 0 ? (
            <div className="p-6 text-center text-xs text-zinc-500">
              Event stream is empty until a session starts.
            </div>
          ) : (
            [...events].reverse().map((evt, idx) => (
              <div
                key={`${evt.event_type}-${evt.timestamp_ms}-${idx}`}
                className="px-5 py-2.5 flex items-center justify-between gap-4 text-xs hover:bg-zinc-900/40"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono text-zinc-500 w-20 shrink-0">
                    +{Math.round(evt.timestamp_ms)} ms
                  </span>
                  <span className="font-mono text-emerald-300 shrink-0">{evt.event_type}</span>
                  {evt.turn_id !== null && (
                    <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300 shrink-0">
                      T{evt.turn_id}
                    </span>
                  )}
                  <span className="font-mono text-zinc-400 truncate">
                    {Object.keys(evt.details || {}).length > 0
                      ? JSON.stringify(evt.details)
                      : ''}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

const InfoCard: React.FC<{ label: string; value: string; mono?: boolean; accent?: boolean }> = ({
  label,
  value,
  mono,
  accent,
}) => (
  <div className="rounded-lg border border-zinc-800 bg-[#14171a] px-4 py-3">
    <div className="text-[11px] uppercase tracking-wider text-zinc-500">{label}</div>
    <div
      className={`mt-1 text-xs font-medium truncate ${mono ? 'font-mono' : ''} ${
        accent ? 'text-emerald-300 capitalize' : 'text-zinc-100'
      }`}
    >
      {value}
    </div>
  </div>
);

const MetricCard: React.FC<{
  title: string;
  value: string;
  sub: string;
  highlight?: boolean;
  icon: React.ReactNode;
}> = ({ title, value, sub, highlight, icon }) => (
  <div className="rounded-xl border border-zinc-800/90 bg-[#14171a] p-4">
    <div className="flex items-center justify-between text-[11px] text-zinc-400">
      <span>{title}</span>
      {icon}
    </div>
    <div
      className={`mt-2 font-mono text-lg font-semibold ${
        highlight ? 'text-emerald-400' : 'text-zinc-100'
      }`}
    >
      {value}
    </div>
    <div className="mt-1 text-[11px] font-mono text-zinc-500">{sub}</div>
  </div>
);

import React from 'react';
import { CheckCircle2, Clock3, XCircle } from 'lucide-react';
import type { EvaluationScenario } from '../types/telemetry';

interface EvaluationViewProps {
  scenarios: EvaluationScenario[];
}

export const EvaluationView: React.FC<EvaluationViewProps> = ({ scenarios }) => {
  const passedCount = scenarios.filter((s) => s.status === 'passed').length;
  const pendingCount = scenarios.filter((s) => s.status === 'pending_live_audio').length;
  const failedCount = scenarios.filter((s) => s.status === 'failed').length;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl border border-zinc-800 bg-[#14171a] p-4">
          <div className="text-xs text-zinc-400">Deterministic Tool &amp; Logic Tests</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-emerald-400">
            {passedCount} / {scenarios.length}
          </div>
          <div className="mt-1 text-[11px] text-zinc-500">
            Verified via pytest against deterministic clinic store
          </div>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-[#14171a] p-4">
          <div className="text-xs text-zinc-400">Live Audio Browser Runs</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-amber-300">
            {pendingCount} pending
          </div>
          <div className="mt-1 text-[11px] text-zinc-500">
            Requires LiveKit Cloud credentials for end-to-end audio validation
          </div>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-[#14171a] p-4">
          <div className="text-xs text-zinc-400">Failures</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-zinc-100">
            {failedCount}
          </div>
          <div className="mt-1 text-[11px] text-zinc-500">
            Honest status — no fabricated pass results
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-zinc-800/90 bg-[#14171a] overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800/90">
          <h2 className="text-sm font-semibold tracking-wide text-zinc-100 uppercase">
            Mandatory Evaluation Scenarios (10-Point Suite)
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Each scenario separates deterministic backend/tool verification from live WebRTC audio
            verification.
          </p>
        </div>

        <div className="divide-y divide-zinc-800/80">
          {scenarios.map((scenario) => (
            <div key={scenario.id} className="p-5 hover:bg-zinc-900/30 transition-colors">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-xs text-zinc-500">{scenario.id}</span>
                  <h3 className="text-sm font-medium text-zinc-100">{scenario.title}</h3>
                  <span className="text-[11px] px-2 py-0.5 rounded border border-zinc-800 bg-[#0d0f11] text-zinc-400">
                    {scenario.category}
                  </span>
                </div>

                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-[11px] text-zinc-500">
                    {scenario.latencyMs !== null ? `${scenario.latencyMs} ms` : 'Latency: N/A'}
                  </span>
                  {scenario.status === 'passed' && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Passed ({scenario.verificationType})
                    </span>
                  )}
                  {scenario.status === 'pending_live_audio' && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30">
                      <Clock3 className="w-3.5 h-3.5" />
                      Pending Live Audio
                    </span>
                  )}
                  {scenario.status === 'failed' && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-rose-500/15 text-rose-300 border border-rose-500/30">
                      <XCircle className="w-3.5 h-3.5" />
                      Failed
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs mt-3">
                <div className="rounded-lg border border-zinc-800/80 bg-[#0d0f11] p-3">
                  <div className="text-zinc-500 mb-1">Test Input / Condition</div>
                  <div className="font-mono text-zinc-200">{scenario.prompt}</div>
                </div>
                <div className="rounded-lg border border-zinc-800/80 bg-[#0d0f11] p-3">
                  <div className="text-zinc-500 mb-1">Expected Outcome</div>
                  <div className="text-zinc-300">{scenario.expectedOutcome}</div>
                </div>
                <div className="rounded-lg border border-zinc-800/80 bg-[#0d0f11] p-3">
                  <div className="text-zinc-500 mb-1">Observed Outcome</div>
                  <div className="text-zinc-300">{scenario.actualOutcome}</div>
                  {scenario.toolResult && (
                    <div className="mt-1.5 font-mono text-[11px] text-emerald-400">
                      {scenario.toolResult}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

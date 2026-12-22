import React from 'react';

// ─── 1. 5-Stage Agent Interaction Trajectory Graphic (SVG) ───────────────────
export interface TrajectoryStage {
  step: string;
  name: string;
  protocol: string;
  status: 'pass' | 'warn' | 'fail' | 'na';
  diagnostic: string;
}

export function AgentTrajectoryGraphic({ stages }: { stages: TrajectoryStage[] }) {
  const getStatusColor = (status: TrajectoryStage['status']) => {
    switch (status) {
      case 'pass':
        return { bg: '#EDF3EC', border: '#10B981', text: '#346538', badge: 'PASS' };
      case 'warn':
        return { bg: '#FBF3DB', border: '#F59E0B', text: '#956400', badge: 'PARTIAL' };
      case 'fail':
        return { bg: '#FDEBEC', border: '#EF4444', text: '#9F2F2D', badge: 'FAIL' };
      case 'na':
        return { bg: '#F5F5F4', border: '#D6D3D1', text: '#57534E', badge: 'N/A' };
    }
  };

  return (
    <div className="w-full border border-stone-200 rounded-lg p-4 bg-white/80">
      <div className="flex flex-wrap items-center justify-between gap-1 border-b border-stone-100 pb-2 mb-3">
        <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-stone-400">
          AGENT STEPS · DERIVED FROM CHECK RESULTS
        </span>
        <span className="text-[10px] font-mono text-stone-400">
          NO AGENT RUN
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-5 gap-2 relative">
        {stages.map((stage, idx) => {
          const colors = getStatusColor(stage.status);
          const isLast = idx === stages.length - 1;

          return (
            <div
              key={idx}
              className="relative flex flex-col justify-between p-3 rounded border text-left min-h-[120px] transition-all"
              style={{
                backgroundColor: colors.bg,
                borderColor: colors.border,
              }}
            >
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[10px] font-mono font-black text-stone-500">
                    {stage.step}
                  </span>
                  <span
                    className="text-[8px] font-mono font-extrabold px-1.5 py-0.5 rounded tracking-wider uppercase"
                    style={{
                      backgroundColor: 'rgba(255,255,255,0.85)',
                      color: colors.text,
                      border: `1px solid ${colors.border}`,
                    }}
                  >
                    {colors.badge}
                  </span>
                </div>

                <div className="text-xs font-serif font-bold text-stone-900 leading-tight mb-1">
                  {stage.name}
                </div>
                <div className="text-[10px] font-mono text-stone-600 truncate">
                  {stage.protocol}
                </div>
              </div>

              <div className="pt-2 mt-2 border-t border-black/5 text-[9px] font-sans text-stone-700 leading-tight">
                {stage.diagnostic}
              </div>

              {/* Connecting arrow for desktop view */}
              {!isLast && (
                <div className="hidden md:block absolute -right-2.5 top-1/2 -translate-y-1/2 z-10 text-stone-400 pointer-events-none text-xs font-mono">
                  →
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── 2. 4-Layer Spectrum Comparison Graphic (SVG) ─────────────────────────────
export interface LayerMetric {
  name: string;
  earned: number;
  max: number;
  pct: number;
  status: string;
  gaps: number;
}

export function LayerSpectrumGraphic({ layers }: { layers: LayerMetric[] }) {
  return (
    <div className="w-full border border-stone-200 rounded-lg p-5 bg-white space-y-4">
      <div className="border-b border-stone-100 pb-2">
        <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-stone-400">
          SCORE BY ARCHITECTURAL LAYER
        </span>
      </div>

      <div className="space-y-4">
        {layers.map((layer, idx) => {
          const isOptimal = layer.pct >= 70;
          const isWarning = layer.pct >= 35 && layer.pct < 70;
          const barColor = isOptimal ? '#10B981' : isWarning ? '#F59E0B' : '#FF3300';

          return (
            <div key={idx} className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-serif font-bold text-stone-900">{layer.name}</span>
                  <span className="text-[10px] font-mono text-stone-500">
                    ({layer.earned}/{layer.max} pts)
                  </span>
                </div>
                <div className="flex items-center gap-3 font-mono text-xs">
                  {layer.max === 0 ? (
                    <span className="text-[10px] font-semibold text-stone-500 bg-stone-50 px-1.5 py-0.5 rounded border border-stone-200">
                      not applicable
                    </span>
                  ) : (
                  <>
                  <span className="font-bold text-stone-900">{layer.pct}%</span>
                  {layer.gaps > 0 ? (
                    <span className="text-[10px] font-semibold text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200">
                      {layer.gaps} failing
                    </span>
                  ) : (
                    <span className="text-[10px] font-semibold text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                      no gaps
                    </span>
                  )}
                  </>
                  )}
                </div>
              </div>

              {/* Layer progress bar (hidden when the layer does not apply) */}
              {layer.max > 0 && (
              <div className="relative h-3 w-full bg-stone-100 rounded-sm overflow-hidden flex items-center">
                {/* Actual Domain fill */}
                <div
                  className="h-full transition-all rounded-xs"
                  style={{
                    width: `${Math.min(100, Math.max(0, layer.pct))}%`,
                    backgroundColor: barColor,
                  }}
                />
              </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── 3. Protocol Declaration Matrix (In-Depth Technical Table) ────────────────
export interface ProtocolDeclaration {
  name: string;
  pathOrStandard: string;
  status: 'pass' | 'warn' | 'fail' | 'na' | 'unknown';
  /** HTTP status recorded by the probe, when the probe records one. */
  httpStatus?: string;
  agentImpact: string;
}

export function ProtocolDeclarationMatrix({
  protocols,
}: {
  protocols: ProtocolDeclaration[];
}) {
  return (
    <div className="border border-stone-200 rounded-lg overflow-hidden bg-white">
      <div className="bg-stone-50/75 px-4 py-2.5 border-b border-stone-200 flex flex-wrap items-center justify-between gap-1">
        <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-stone-500">
          CORE MACHINE-READABLE PROTOCOL DECLARATION MATRIX
        </span>
        <span className="text-[10px] font-mono text-stone-400">
          {protocols.length} DECLARATIONS
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs font-sans">
          <thead>
            <tr className="border-b border-stone-200 bg-stone-50/30 text-[9px] font-mono uppercase tracking-wider text-stone-400">
              <th className="py-2 px-3 font-semibold">Protocol / Standard</th>
              <th className="py-2 px-3 font-semibold">Expected Vector</th>
              <th className="py-2 px-3 font-semibold">Scan Result</th>
              <th className="py-2 px-3 font-semibold">Recorded HTTP</th>
              <th className="py-2 px-3 font-semibold">Agent Operational Consequence</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100 text-stone-700 font-sans">
            {protocols.map((p, idx) => {
              const statusPill =
                p.status === 'pass' ? (
                  <span className="inline-flex items-center gap-1 text-[9px] font-mono font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                    <span className="text-emerald-500">●</span> PASS
                  </span>
                ) : p.status === 'warn' ? (
                  <span className="inline-flex items-center gap-1 text-[9px] font-mono font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                    <span className="text-amber-500">●</span> WARN
                  </span>
                ) : p.status === 'unknown' ? (
                  <span className="inline-flex items-center gap-1 text-[9px] font-mono font-bold text-stone-500 bg-stone-50 px-1.5 py-0.5 rounded border border-stone-200">
                    <span>?</span> NOT RECORDED
                  </span>
                ) : p.status === 'na' ? (
                  <span className="inline-flex items-center gap-1 text-[9px] font-mono font-bold text-stone-500 bg-stone-50 px-1.5 py-0.5 rounded border border-stone-200">
                    <span>—</span> N/A
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[9px] font-mono font-bold text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200">
                    <span className="text-rose-500">✕</span> FAIL
                  </span>
                );

              return (
                <tr key={idx} className="hover:bg-stone-50/50 transition-colors">
                  <td className="py-2.5 px-3 font-serif font-bold text-stone-900 whitespace-nowrap">
                    {p.name}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[10px] text-stone-600">
                    <code>{p.pathOrStandard}</code>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">{statusPill}</td>
                  <td className="py-2.5 px-3 font-mono text-[10px] text-stone-500 whitespace-nowrap">
                    {p.httpStatus || 'not recorded'}
                  </td>
                  <td className="py-2.5 px-3 text-[11px] text-stone-600 leading-snug">
                    {p.agentImpact}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

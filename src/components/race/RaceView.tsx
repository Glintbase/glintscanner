"use client";

import React, { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import Link from 'next/link';
import { Check, Copy, ExternalLink, Loader2, ShieldAlert } from 'lucide-react';
import {
  RUN_STATUS_TEXT,
  VERDICT_TEXT,
  applyRaceEvent,
  fastestVerified,
  initialRaceState,
  isDeadEnd,
  type LaneState,
  type RaceEvent,
  type RaceState,
} from '@/lib/sim/raceState';

type Action = { type: 'event'; event: RaceEvent } | { type: 'error'; message: string };

function reducer(state: RaceState, a: Action): RaceState {
  if (a.type === 'error') return { ...state, error: a.message, status: state.status === 'connecting' ? 'failed' : state.status };
  return applyRaceEvent(state, a.event);
}

const fmtBytes = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : b >= 1024 ? `${(b / 1024).toFixed(1)} KB` : `${b} B`);
const fmtSecs = (ms: number | null) => (ms === null ? '–' : `${(ms / 1000).toFixed(1)}s`);
const fmtUsd = (n: number) => (n === 0 ? '$0' : n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(3)}`);

const TONE: Record<string, string> = {
  good: 'text-emerald-400 border-emerald-700/60 bg-emerald-950/30',
  warn: 'text-amber-400 border-amber-700/60 bg-amber-950/30',
  bad: 'text-red-400 border-red-800/60 bg-red-950/30',
  neutral: 'text-stone-400 border-white/[0.1] bg-white/[0.03]',
};

function statusColor(r: { status: number | null; error: string | null }) {
  if (r.error || r.status === null) return 'text-red-400';
  if (r.status >= 400) return 'text-red-400';
  if (r.status >= 300) return 'text-amber-400';
  return 'text-emerald-400';
}

function Lane({ lane, raceT, finished }: { lane: LaneState; raceT: number; finished: boolean }) {
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [lane.requests.length]);

  const deadEnds = lane.requests.filter(isDeadEnd).length;
  const running = !lane.run && lane.startT !== null;
  const elapsed = lane.startT === null ? null : (lane.endT ?? (finished ? lane.startT : raceT)) - lane.startT;
  const verdict = lane.grade ? VERDICT_TEXT[lane.grade.verdict] : null;

  return (
    <div className="bg-[#121214] border border-white/[0.08] rounded-xl flex flex-col min-w-0 overflow-hidden">
      <div className="px-4 pt-4 pb-3 border-b border-white/[0.06] space-y-2">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-sm font-mono font-bold text-white leading-snug">{lane.label}</h3>
          {running && <Loader2 className="w-4 h-4 text-[#FF3300] animate-spin shrink-0" aria-label="running" />}
        </div>
        <div className="text-[11px] font-mono text-stone-400">{lane.stage}</div>
        <div className="grid grid-cols-4 gap-2 pt-1 text-center">
          {[
            ['Requests', String(lane.requests.length)],
            ['Dead ends', String(deadEnds)],
            ['Model calls', String(lane.modelCalls)],
            ['Time', fmtSecs(elapsed)],
          ].map(([k, v]) => (
            <div key={k} className="bg-black/30 rounded-md py-1.5">
              <div className={`text-sm font-mono font-bold tabular-nums ${k === 'Dead ends' && deadEnds > 0 ? 'text-red-400' : 'text-white'}`}>{v}</div>
              <div className="text-[9px] font-mono uppercase tracking-wider text-stone-500">{k}</div>
            </div>
          ))}
        </div>
      </div>

      <div ref={listRef} className="h-56 overflow-y-auto px-3 py-2 space-y-1 font-mono text-[11px]">
        {lane.requests.length === 0 && <div className="text-stone-600 py-6 text-center">No requests yet</div>}
        {lane.requests.map((r) => (
          <div key={r.seq} className="flex items-center gap-2 min-w-0" title={r.url}>
            <span className={`w-9 shrink-0 tabular-nums ${statusColor(r)}`}>{r.status ?? 'ERR'}</span>
            <span className="truncate text-stone-200 flex-1">
              {r.external && <span className="text-stone-500">{r.host}</span>}
              {r.path}
            </span>
            {r.challenge.length > 0 && <ShieldAlert className="w-3 h-3 text-amber-400 shrink-0" aria-label="bot challenge" />}
            <span className="text-stone-500 shrink-0 tabular-nums">{fmtBytes(r.bytes)}</span>
            <span className="text-stone-600 shrink-0 tabular-nums w-12 text-right">{r.ms}ms</span>
          </div>
        ))}
      </div>

      <div className="px-4 py-3 border-t border-white/[0.06] space-y-2 min-h-[5.5rem]">
        {!lane.run && lane.lastText && <p className="text-[12px] text-stone-300 leading-relaxed line-clamp-3">{lane.lastText}</p>}
        {!lane.run && lane.lastTool && <p className="text-[10px] font-mono text-stone-500 truncate">→ {lane.lastTool}</p>}
        {lane.run && (
          <>
            {verdict && <span className={`inline-block text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${TONE[verdict.tone]}`}>{verdict.label}</span>}
            {lane.run.finalAnswer ? (
              <p className="text-[12px] text-stone-100 leading-relaxed">{lane.run.finalAnswer}</p>
            ) : (
              <p className="text-[12px] text-stone-400">{RUN_STATUS_TEXT[lane.run.status] ?? lane.run.status}: no final answer.</p>
            )}
            {lane.grade?.quote && lane.grade.verdict === 'supported' && (
              <blockquote className="border-l-2 border-emerald-700/70 pl-2 text-[11px] font-mono text-stone-300">
                “{lane.grade.quote}”
                {lane.grade.sourceUrl && (
                  <a href={lane.grade.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="block text-[10px] text-stone-500 hover:text-stone-300 truncate pt-0.5">
                    {lane.grade.sourceUrl}
                  </a>
                )}
              </blockquote>
            )}
            {lane.grade && lane.grade.verdict !== 'supported' && <p className="text-[10px] font-mono text-stone-500">{lane.grade.reason}</p>}
          </>
        )}
      </div>
    </div>
  );
}

export default function RaceView({ raceId }: { raceId: string }) {
  const [state, dispatch] = useReducer(reducer, undefined, initialRaceState);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(0);
  const lastEventAt = useRef<{ t: number; wall: number }>({ t: 0, wall: 0 });

  useEffect(() => {
    const es = new EventSource(`/api/race/${raceId}/events`);
    es.addEventListener('sim', (msg) => {
      try {
        const event = JSON.parse((msg as MessageEvent).data) as RaceEvent;
        lastEventAt.current = { t: event.t, wall: Date.now() };
        dispatch({ type: 'event', event });
      } catch {
        /* ignore a malformed line */
      }
    });
    es.addEventListener('end', () => es.close());
    es.onerror = () => {
      if (es.readyState === EventSource.CLOSED) dispatch({ type: 'error', message: 'Lost the connection to the race stream.' });
    };
    return () => es.close();
  }, [raceId]);

  // Tick the lane clocks between events while the race runs.
  useEffect(() => {
    if (state.status !== 'running') return;
    const id = setInterval(() => setNow(lastEventAt.current.t + (Date.now() - lastEventAt.current.wall)), 500);
    return () => clearInterval(id);
  }, [state.status]);

  const raceT = state.status === 'running' ? Math.max(now, state.t) : state.t;
  const winner = useMemo(() => fastestVerified(state.rows), [state.rows]);
  const host = state.site ? state.site.replace(/^https?:\/\//, '') : null;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked */
    }
  };

  return (
    <div className="w-full max-w-6xl mx-auto space-y-5">
      <div className="bg-[#121214] border border-white/[0.08] rounded-xl p-5 sm:p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
            {host && <span className="bg-[#1C1C1F] border border-white/[0.08] rounded-md px-2.5 py-1 font-bold text-white">{host}</span>}
            <span className="text-stone-400">All agents on {state.model === 'claude-haiku-5-5' ? 'Claude Haiku 5.5' : state.model ?? '…'}, each in its own sandbox</span>
            <span
              className={`uppercase font-bold tracking-wider px-2 py-0.5 rounded border ${
                state.status === 'finished' ? TONE.good : state.status === 'failed' ? TONE.bad : TONE.warn
              }`}
            >
              {state.status === 'queued' ? `Queued${state.position ? ` · #${state.position + 1}` : ''}` : state.status === 'connecting' ? 'Connecting' : state.status}
            </span>
          </div>
          <button onClick={copyLink} className="inline-flex items-center gap-1.5 text-xs font-mono text-stone-300 hover:text-white border border-white/[0.1] rounded-md px-2.5 py-1 cursor-pointer">
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy share link'}
          </button>
        </div>
        <h1 className="text-xl sm:text-2xl font-serif text-stone-100 leading-snug">{state.intent ?? 'Loading race…'}</h1>
        {state.error && <p className="text-sm text-red-400">{state.error}</p>}
      </div>

      {state.order.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {state.order.map((h) => (
            <Lane key={h} lane={state.lanes[h]} raceT={raceT} finished={state.status === 'finished'} />
          ))}
        </div>
      )}

      {state.rows && (
        <div className="bg-[#121214] border border-white/[0.08] rounded-xl p-5 space-y-3 overflow-x-auto">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-mono font-bold uppercase tracking-wider text-white">Scorecard</h2>
            <span className="text-xs font-mono text-stone-400">
              {winner ? `Fastest verified answer: ${winner.label} (${winner.seconds?.toFixed(0)}s)` : 'No agent produced a verified answer.'}
              {state.totalUsd !== null && ` · whole race ${fmtUsd(state.totalUsd)}`}
            </span>
          </div>
          <table className="w-full text-xs font-mono min-w-[640px]">
            <thead className="text-stone-500 text-left">
              <tr>
                {['Agent', 'Result', 'Requests', 'Dead ends', 'Blocked', 'Model calls', 'Tokens', 'Cost', 'Time'].map((h) => (
                  <th key={h} className="font-normal py-1.5 pr-3">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="text-stone-200">
              {state.rows.map((r) => (
                <tr key={r.harness} className="border-t border-white/[0.06]">
                  <td className="py-2 pr-3 text-white">{r.label}</td>
                  <td className="py-2 pr-3">{VERDICT_TEXT[r.verdict]?.label ?? r.verdict}</td>
                  <td className="py-2 pr-3 tabular-nums">{r.targetRequests}</td>
                  <td className={`py-2 pr-3 tabular-nums ${r.deadEnds ? 'text-red-400' : ''}`}>{r.deadEnds}</td>
                  <td className={`py-2 pr-3 tabular-nums ${r.blocked ? 'text-amber-400' : ''}`}>{r.blocked}</td>
                  <td className="py-2 pr-3 tabular-nums">{r.modelCalls}</td>
                  <td className="py-2 pr-3 tabular-nums">{r.tokens.toLocaleString()}</td>
                  <td className="py-2 pr-3 tabular-nums">{fmtUsd(r.usd)}</td>
                  <td className="py-2 pr-3 tabular-nums">{r.seconds === null ? '–' : `${r.seconds.toFixed(0)}s`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="text-[11px] font-mono text-stone-500 leading-relaxed space-y-1 px-1">
        <p>
          Real agents, run as shipped: each request listed was recorded by a proxy inside that agent&apos;s sandbox. Tokens and cost come from the model provider&apos;s usage reports.
          &quot;Quote verified&quot; means a sentence supporting the answer was found word for word in a page the agent actually fetched. Codex speaks OpenAI&apos;s API, so it reaches Haiku 5.5 through a translation gateway.
        </p>
        <p>
          Want this across your real user tasks, with fixes proven by re-running?{' '}
          <Link href="https://glintbase.dev/enterprise" className="text-stone-300 hover:text-white inline-flex items-center gap-1">
            Glintbase audits <ExternalLink className="w-3 h-3" />
          </Link>
        </p>
      </div>
    </div>
  );
}

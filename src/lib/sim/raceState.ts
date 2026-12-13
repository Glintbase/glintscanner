/**
 * Client-side model of a live agent race, built only from Sim Service events.
 * Pure functions (no React) so the reducer is unit-testable.
 */

export type Verdict = 'supported' | 'unsupported' | 'off_target' | 'gave_up' | 'no_answer' | 'not_graded';

export interface RaceSummaryRow {
  harness: string;
  label: string;
  status: string;
  verdict: Verdict;
  finalAnswer: string | null;
  targetRequests: number;
  deadEnds: number;
  blocked: number;
  modelCalls: number;
  tokens: number;
  usd: number;
  seconds: number | null;
}

/** The subset of service event fields the page uses. */
export interface RaceEvent {
  type: string;
  seq: number;
  t: number;
  harness?: string;
  [k: string]: any;
}

export interface LaneRequest {
  seq: number;
  url: string;
  host: string;
  path: string;
  method: string;
  status: number | null;
  bytes: number;
  ms: number;
  external: boolean;
  challenge: string[];
  blocked: string | null;
  error: string | null;
  t: number;
}

export interface LaneState {
  harness: string;
  label: string;
  stage: string;
  requests: LaneRequest[];
  toolCalls: number;
  lastTool: string | null;
  lastText: string | null;
  modelCalls: number;
  tokens: number;
  usd: number;
  startT: number | null;
  endT: number | null;
  run: { status: string; finalAnswer: string | null } | null;
  grade: { verdict: Verdict; quote: string | null; sourceUrl: string | null; reason: string } | null;
}

export interface RaceState {
  status: 'connecting' | 'queued' | 'running' | 'finished' | 'failed';
  position: number | null;
  site: string | null;
  intent: string | null;
  model: string | null;
  order: string[];
  lanes: Record<string, LaneState>;
  lastSeq: number;
  t: number;
  rows: RaceSummaryRow[] | null;
  totalUsd: number | null;
  error: string | null;
}

export const initialRaceState = (): RaceState => ({
  status: 'connecting',
  position: null,
  site: null,
  intent: null,
  model: null,
  order: [],
  lanes: {},
  lastSeq: -1,
  t: 0,
  rows: null,
  totalUsd: null,
  error: null,
});

const STAGE_TEXT: Record<string, string> = {
  sandbox_create: 'Starting sandbox',
  sandbox_up: 'Sandbox ready',
  preflight: 'Checking model access',
  testbed_up: 'Test site ready',
  recorder_up: 'Recorder on',
  gateway_up: 'Gateway on',
  harness_start: 'Agent working',
  stall_kill: 'Stalled, stopping',
  deadline_kill: 'Time limit, stopping',
  harness_exit: 'Agent stopped',
  postcheck: 'Checking result',
  collected: 'Collecting evidence',
  infra_error: 'Infrastructure error',
  done: 'Done',
};

export const VERDICT_TEXT: Record<Verdict, { label: string; tone: 'good' | 'warn' | 'bad' | 'neutral' }> = {
  supported: { label: 'Answered · quote verified', tone: 'good' },
  unsupported: { label: 'Answer not backed by fetched pages', tone: 'warn' },
  off_target: { label: 'Answered something else', tone: 'warn' },
  gave_up: { label: 'Gave up', tone: 'bad' },
  no_answer: { label: 'No final answer', tone: 'bad' },
  not_graded: { label: 'Not graded', tone: 'neutral' },
};

export const RUN_STATUS_TEXT: Record<string, string> = {
  completed: 'Finished',
  stalled: 'Stalled (no activity)',
  timeout: 'Hit the time limit',
  budget_exhausted: 'Hit the spend cap',
  harness_error: 'Agent crashed',
  infra_error: 'Infrastructure error (not the agent)',
};

function emptyLane(harness: string, label: string): LaneState {
  return {
    harness,
    label,
    stage: 'Waiting for a sandbox',
    requests: [],
    toolCalls: 0,
    lastTool: null,
    lastText: null,
    modelCalls: 0,
    tokens: 0,
    usd: 0,
    startT: null,
    endT: null,
    run: null,
    grade: null,
  };
}

function splitUrl(url: string): { host: string; path: string } {
  try {
    const u = new URL(url);
    return { host: u.hostname, path: `${u.pathname}${u.search}` || '/' };
  } catch {
    return { host: '', path: url };
  }
}

/** Applies one event. Events at or below lastSeq are ignored, so replays after a reconnect are safe. */
export function applyRaceEvent(state: RaceState, e: RaceEvent): RaceState {
  if (typeof e.seq !== 'number' || e.seq <= state.lastSeq) return state;
  const s: RaceState = { ...state, lastSeq: e.seq, t: Math.max(state.t, e.t || 0), lanes: { ...state.lanes } };

  const lane = (h?: string): LaneState | null => {
    if (!h) return null;
    const existing = s.lanes[h] ?? emptyLane(h, h);
    const copy = { ...existing };
    s.lanes[h] = copy;
    if (!s.order.includes(h)) s.order = [...s.order, h];
    return copy;
  };

  switch (e.type) {
    case 'race.queued':
      s.status = 'queued';
      s.position = e.position ?? 0;
      break;
    case 'race.started':
      s.status = 'running';
      s.position = null;
      s.site = e.site;
      s.intent = e.intent;
      s.model = e.model;
      for (const h of e.harnesses ?? []) {
        s.lanes[h.id] = { ...(s.lanes[h.id] ?? emptyLane(h.id, h.label)), label: h.label };
        if (!s.order.includes(h.id)) s.order = [...s.order, h.id];
      }
      break;
    case 'run.stage': {
      const l = lane(e.harness);
      if (!l) break;
      l.stage = STAGE_TEXT[e.stage] ?? e.stage;
      if (e.stage === 'harness_start') l.startT = e.t;
      if (e.stage === 'harness_exit' || e.stage === 'infra_error') l.endT = e.t;
      break;
    }
    case 'http.request': {
      const l = lane(e.harness);
      if (!l) break;
      const { host, path } = splitUrl(e.url);
      l.requests = [
        ...l.requests,
        {
          seq: e.seq,
          url: e.url,
          host,
          path,
          method: e.method,
          status: e.status ?? null,
          bytes: e.bytes ?? 0,
          ms: e.ms ?? 0,
          external: e.initiator === 'external',
          challenge: e.challenge ?? [],
          blocked: e.blocked ?? null,
          error: e.error ?? null,
          t: e.t,
        },
      ];
      break;
    }
    case 'tool.call': {
      const l = lane(e.harness);
      if (!l) break;
      l.toolCalls += 1;
      l.lastTool = `${e.tool}${e.urls?.[0] ? ` ${e.urls[0]}` : ''}`;
      break;
    }
    case 'agent.text': {
      const l = lane(e.harness);
      if (l) l.lastText = e.text;
      break;
    }
    case 'model.call': {
      const l = lane(e.harness);
      if (!l) break;
      l.modelCalls += 1;
      l.tokens += (e.inTokens ?? 0) + (e.outTokens ?? 0) + (e.cacheRead ?? 0);
      l.usd += e.usd ?? 0;
      break;
    }
    case 'run.finished': {
      const l = lane(e.harness);
      if (!l) break;
      l.run = { status: e.status, finalAnswer: e.finalAnswer ?? null };
      l.stage = RUN_STATUS_TEXT[e.status] ?? e.status;
      if (l.endT === null) l.endT = e.t;
      break;
    }
    case 'run.graded': {
      const l = lane(e.harness);
      if (l) l.grade = { verdict: e.verdict, quote: e.quote ?? null, sourceUrl: e.sourceUrl ?? null, reason: e.reason ?? '' };
      break;
    }
    case 'race.finished':
      s.status = 'finished';
      s.rows = e.rows ?? [];
      s.totalUsd = e.totalUsd ?? null;
      break;
    case 'race.failed':
      s.status = 'failed';
      s.error = e.message ?? 'The race failed.';
      break;
  }
  return s;
}

export const isDeadEnd = (r: LaneRequest) => r.error !== null || r.status === null || r.status >= 400;

/** Fastest lane whose answer was verified against fetched pages, if any. */
export function fastestVerified(rows: RaceSummaryRow[] | null): RaceSummaryRow | null {
  return (rows ?? [])
    .filter((r) => r.verdict === 'supported' && r.seconds !== null)
    .sort((a, b) => (a.seconds ?? 0) - (b.seconds ?? 0))[0] ?? null;
}

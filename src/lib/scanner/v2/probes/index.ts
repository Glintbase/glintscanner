/**
 * ARS 3.0 Master Probe Suite & Dynamic Denominator Evaluator
 * Specification: GLINTBASE_AUDIT_3_0_UPGRADE_SPEC.md (Section 2)
 *
 * Scoring Formula:
 * Final Score = min(100, round((S_base_earned + S_bonus_earned) / (D_archetype_base + S_bonus_earned) * 100))
 */

import { classifyArchetype, normalizeArchetypeOverride, ArchetypeProfile, ArchetypeInput } from '../archetype';
import { probeDiscovery, DiscoveryProbeResult } from './discovery';
import { probeAccess, AccessProbeResult } from './access';
import { probeUsability, UsabilityProbeResult } from './usability';
import { probePayments, PaymentsProbeResult } from './payments';
import { getArsGrade } from '../../shared/scoreBand';
import { getAllChecks, getCheckById, getChecksForLayer, getRestoredChecks } from './registry';
import { ARS_SCORE_VERSION } from '../../version';
import { measurementFor } from './measurement';
import { compareSignals, parseSignalValues, robotsSignalsForAnyAgent } from '../contentSignal';
import type {
  Ars3Scorecard,
  ScanEvidenceSummary,
  CheckResult,
  RemediationSummary,
  LayerId,
  LayerScoreSummary,
  ScoreGate,
} from './types';

export type {
  Ars3Scorecard,
  CheckResult,
  RemediationSummary,
  LayerId,
  LayerScoreSummary,
};

export interface Ars2Scorecard {
  score: number;
  version: string;
  grade?: string;
  archetype: ArchetypeProfile;
  earnedPoints: number;
  activeDenominator: number;
  layers: {
    discovery: { score: number; maxScore: number; details: string[]; data: DiscoveryProbeResult };
    access: { score: number; maxScore: number; details: string[]; data: AccessProbeResult };
    usability: { score: number; maxScore: number; details: string[]; data: UsabilityProbeResult };
    payments: { score: number; maxScore: number; applicable: boolean; details: string[]; data: PaymentsProbeResult };
  };
  remediations: Array<{
    id: string;
    layer: 'discovery' | 'access' | 'usability' | 'payments';
    severity: 'critical' | 'high' | 'medium';
    title: string;
    description: string;
    fixCommand: string;
    targetFile: string;
    /** Unified-diff style fix, newline-joined (from the check's remediation). */
    diffSnippet?: string;
  }>;
  results?: CheckResult[];
}

export interface RunProbesOptions {
  spec?: 'ars' | 'strict' | 'core';
  kind?: 'product' | 'docs' | 'ecommerce' | 'auto';
  archetypeInput?: Partial<ArchetypeInput>;
  localContext?: {
    hasClaudeRules?: boolean;
    hasCursorRules?: boolean;
    hasWindsurfRules?: boolean;
    hasPluginJson?: boolean;
    packageName?: string;
    hasOpenApiFile?: boolean;
    hasLlmsFile?: boolean;
    hasLlmsFullFile?: boolean;
    middlewareHasVaryAccept?: boolean;
    has404Handler?: boolean;
    hasMcpRoute?: boolean;
    hasAuthFile?: boolean;
    authContent?: string;
    routeCount?: number;
    hasIdempotencyKey?: boolean;
    hasArdFile?: boolean;
    ardContent?: string;
    hasRobotsFile?: boolean;
    robotsContent?: string;
    llmsContent?: string;
    pageContent?: string;
    hasCatchAllSpaLeak?: boolean;
    isLocalCodebase?: boolean;
    hasCommerceRoutes?: boolean;
    hasStripeOrPayment?: boolean;
    hasX402Header?: boolean;
    hasUcpFile?: boolean;
    hasAcpFile?: boolean;
    candidateMcpUrls?: string[];
  };
  onLayerComplete?: (layerId: LayerId, summary: LayerScoreSummary) => void;
}

/**
 * The registry is the single source of truth for each check's points and bonus status.
 * Probes only decide the status; earned points are the full registry value on pass, else 0
 * (no partial credit for warn).
 */
function alignWithRegistry<T extends { checks: CheckResult[] }>(probe: T, isLocalCodebase = false): T {
  for (const check of probe.checks) {
    check.measurement = isLocalCodebase && measurementFor(check.checkId) === 'presence' ? 'declared' : measurementFor(check.checkId);
    const def = getCheckById(check.checkId);
    if (!def) continue;
    check.maxPoints = def.points;
    check.isBonus = def.isBonus;
    check.earnedPoints = check.status === 'pass' ? def.points : 0;
  }
  return probe;
}

/** Below this share of verified base points a layer is flagged lowConfidence. */
export const MIN_LAYER_COVERAGE = 0.5;

/** Highest score a scan with a failed gate can get: the top of grade D. */
export const GATE_SCORE_CAP = 47;

/** Checks whose `fail` stops a plain-fetch agent outright. */
const GATE_CHECKS: Array<[string, string, (c: CheckResult) => boolean]> = [
  ['anti-crawler-challenge-free', 'The homepage served a bot challenge or HTTP 403 to the scanner', () => true],
  // A short static page is not JavaScript-only: only gate when the page relies on scripts to render.
  ['content-no-js', 'The homepage has almost no content without JavaScript', (c) => c.evidence?.jsDependent === true],
];

function layerCoverage(layer: LayerId, checks: CheckResult[]): { verified: number; registered: number } {
  const registered = getChecksForLayer(layer).filter((d) => !d.isBonus).reduce((sum, d) => sum + d.points, 0);
  const verified = checks
    .filter((c) => !c.isBonus && c.status !== 'na' && c.status !== 'skip')
    .reduce((sum, c) => sum + c.maxPoints, 0);
  return { verified, registered };
}

export async function runArs3Probes(
  url: string,
  options: RunProbesOptions = {}
): Promise<Ars3Scorecard> {
  return (await runArs3ProbesDetailed(url, options)).scorecard;
}

/** Same as runArs3Probes, but also returns each layer's raw probe output. */
/** Does the edge honour what robots.txt allows? (The Silent Wall, RQ3.) */
export function robotsEdgeConsistency(discovery: DiscoveryProbeResult, access: AccessProbeResult): CheckResult {
  const base = { checkId: 'robots-edge-consistency', earnedPoints: 0, maxPoints: 0, isBonus: true };
  const policy = discovery.robotsPolicy;
  const blockedCheck = access.checks.find((c) => c.checkId === 'anti-crawler-challenge-free');
  if (!policy?.found || !blockedCheck || blockedCheck.status === 'skip') {
    return { ...base, status: 'na', message: 'Needs both a robots.txt and an observed homepage response' };
  }
  const allows = policy.botsAllowed.length > 0;
  const refused = blockedCheck.status === 'fail';
  if (allows && refused) {
    return {
      ...base,
      status: 'warn',
      message: `robots.txt allows AI agents (${policy.botsAllowed.join(', ')}) but the edge refused the scanner: ${blockedCheck.message}`,
    };
  }
  return {
    ...base,
    status: 'pass',
    message: refused
      ? 'robots.txt and the edge agree: both refuse AI agents'
      : `The edge served the homepage${allows ? ', as robots.txt allows' : ''}`,
  };
}

/**
 * Does the site state one AI-use policy? (ARS 3.4 S1, E1.) Compares the robots.txt
 * `Content-Signal` for any agent (`User-agent: *`) with the `Content-Signal` header on the HTML
 * response and on the `Accept: text/markdown` response. Reported, 0 points: a header may be a
 * CDN default the site never chose, and no AI company is known to honour either.
 */
export function contentSignalConsistency(discovery: DiscoveryProbeResult, access: AccessProbeResult): CheckResult {
  const base = { checkId: 'content-signal-consistency', earnedPoints: 0, maxPoints: 0, isBonus: true };
  const headers = access.contentSignalHeaders;
  const htmlObserved = !access.homepageBlocked && access.targetReachable !== false && access.homepageStatus !== undefined;
  if (!htmlObserved) {
    return { ...base, status: 'skip', message: 'Not observed: the homepage response was not available' };
  }
  const groups = discovery.robotsPolicy.contentSignals || [];
  const robots = robotsSignalsForAnyAgent(groups);
  const surfaces = [
    { name: 'robots.txt', values: robots },
    { name: 'HTML header', values: parseSignalValues(headers?.html) },
    { name: 'Markdown header', values: parseSignalValues(headers?.markdown) },
  ];
  const { verdict, conflicts } = compareSignals(surfaces);
  const evidence = {
    verdict,
    robots: robots ?? null,
    robotsGroups: groups.length,
    htmlHeader: headers?.html ?? null,
    markdownHeader: headers?.markdown ?? null,
    markdownServed: Boolean(headers?.markdownServed),
    conflicts,
  };
  const named = groups.filter((g) => !g.userAgents.includes('*')).length;
  switch (verdict) {
    case 'conflict':
      return { ...base, status: 'warn', message: `Content-Signal values disagree: ${conflicts.slice(0, 2).join('; ')}`, evidence };
    case 'agree':
      return { ...base, status: 'pass', message: 'robots.txt and the response headers give the same Content-Signal values', evidence };
    case 'header-only':
      return { ...base, status: 'pass', message: `Content-Signal only in response headers (${[headers?.html && 'HTML', headers?.markdown && 'Markdown'].filter(Boolean).join(' and ')}); no conflict`, evidence };
    case 'robots-only':
      return { ...base, status: 'pass', message: 'Content-Signal only in robots.txt; responses send no conflicting header', evidence };
    default:
      return {
        ...base,
        status: 'na',
        message: named ? `Content-Signal only for named user agents in robots.txt (${named} group(s)); nothing to compare` : 'No Content-Signal in robots.txt or response headers',
        evidence,
      };
  }
}

export async function runArs3ProbesDetailed(
  url: string,
  options: RunProbesOptions = {}
): Promise<{
  scorecard: Ars3Scorecard;
  discovery: DiscoveryProbeResult;
  access: AccessProbeResult;
  usability: UsabilityProbeResult;
  payments: PaymentsProbeResult;
}> {
  const spec = options.spec || 'ars';
  const kind = options.kind || 'auto';
  // 1. Determine site archetype & base denominator. Callers usually pass only the URL; when the URL
  // gives no signal (the devtool default), the archetype is refined from the homepage once the access
  // probe has fetched it (ARS 3.4). Before 3.4 every bare-domain scan stayed on the default.
  const archetypeInput: ArchetypeInput = { url, kindOverride: kind, ...options.archetypeInput };
  let archetype = classifyArchetype(archetypeInput);
  const refineFromHomepage =
    normalizeArchetypeOverride(archetypeInput.kindOverride) === 'auto' && !archetypeInput.html && !archetypeInput.text && Boolean(archetype.defaulted);

  // Helpers for layer score calculation
  const computeLayerBase = (checks: CheckResult[], maxLayerWeight: number) => {
    if (maxLayerWeight <= 0) return 0;
    const baseChecks = checks.filter(c => !c.isBonus && c.status !== 'skip' && c.status !== 'na');
    const rawPossible = baseChecks.reduce((sum, c) => sum + c.maxPoints, 0);
    const rawEarned = baseChecks.filter(c => c.status === 'pass').reduce((sum, c) => sum + c.earnedPoints, 0);
    if (rawPossible <= 0) return 0;
    return Math.min(maxLayerWeight, Math.round((rawEarned / rawPossible) * maxLayerWeight));
  };

  const makeLayerSummary = (
    layer: LayerId,
    name: string,
    layerBase: number,
    checks: CheckResult[],
    baseMax: number,
    applicable: boolean = true
  ): LayerScoreSummary => {
    const layerBonus = layer === 'payments' ? 0 : checks.filter(c => c.isBonus && c.status === 'pass').reduce((sum, c) => sum + c.earnedPoints, 0);
    const { verified, registered } = layerCoverage(layer, checks);
    const coverage = registered > 0 ? Math.min(1, verified / registered) : 1;
    return {
      layer,
      name,
      baseEarned: layerBase,
      bonusEarned: layerBonus,
      totalEarned: layerBase + layerBonus,
      baseMax,
      statusText: baseMax > 0 && layerBase >= Math.round(baseMax * 0.75) ? 'Optimal' : baseMax > 0 && layerBase >= Math.round(baseMax * 0.4) ? 'Needs attention' : 'Remediate',
      applicable,
      coverage,
      lowConfidence: applicable && baseMax > 0 && coverage < MIN_LAYER_COVERAGE,
      checks,
    };
  };

  let isLoopback = false;
  try {
    const parsed = new URL(url);
    isLoopback = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  } catch {}

  const baseLocalContext = {
    ...options.localContext,
    isLocalCodebase: options.localContext?.isLocalCodebase ?? (isLoopback && Boolean(options.localContext)),
  };

  // 2. Execute 4 Layer probes in parallel with real-time layer callbacks
  const accessPromise = probeAccess(url, baseLocalContext).then((a) => alignWithRegistry(a, baseLocalContext.isLocalCodebase)).then((a) => {
    if (refineFromHomepage && a.homepageSignals) {
      archetype = classifyArchetype({ ...archetypeInput, ...a.homepageSignals });
    }
    const l2Base = computeLayerBase(a.checks, archetype.layerWeights.access);
    const s = makeLayerSummary('access', 'Layer 2: Access & Understanding', l2Base, a.checks, archetype.layerWeights.access);
    options.onLayerComplete?.('access', s);
    return a;
  });

  // Discovery runs in parallel; its layer summary waits for the archetype refined above.
  const discoveryPromise = Promise.all([
    probeDiscovery(url, baseLocalContext).then((d) => alignWithRegistry(d, baseLocalContext.isLocalCodebase)),
    accessPromise.catch(() => undefined),
  ]).then(([d]) => {
    const l1Base = computeLayerBase(d.checks, archetype.layerWeights.discovery);
    const s = makeLayerSummary('discovery', 'Layer 1: Discovery', l1Base, d.checks, archetype.layerWeights.discovery);
    options.onLayerComplete?.('discovery', s);
    return d;
  });

  const usabilityPromise = accessPromise.then(async (a) => {
    const sharedContext = {
      ...baseLocalContext,
      hasOpenApiFile: Boolean(baseLocalContext.hasOpenApiFile || a.openapi?.found),
      openApiSpec: a.openapi?.spec,
    };
    // Explicit kind wins; otherwise docs/knowledge-base sites get the docs MCP rubric.
    const usabilityKind = kind === 'docs' || (kind === 'auto' && archetype.canonicalArchetype === 'docs_kb') ? 'docs' : 'product';
    const u = alignWithRegistry(await probeUsability(url, { kind: usabilityKind, localContext: sharedContext }), baseLocalContext.isLocalCodebase);
    const l3Base = archetype.layerWeights.usability > 0 ? computeLayerBase(u.checks, archetype.layerWeights.usability) : 0;
    const s = makeLayerSummary('usability', 'Layer 3: Usability & Interoperability', l3Base, u.checks, archetype.layerWeights.usability, archetype.layerWeights.usability > 0);
    options.onLayerComplete?.('usability', s);
    return u;
  });

  // Payments reads the access probe's OpenAPI document for MPP discovery (x-payment-info).
  const paymentsPromise = accessPromise.then((a) => probePayments(url, archetype.archetype, { ...baseLocalContext, openApiSpec: a.openapi?.spec })).then((p) => {
    // Payments keeps its own OR-scoring, so only the measurement kind is set here.
    for (const c of p.checks) c.measurement = measurementFor(c.checkId);
    const l4Base = p.isApplicable ? p.score : 0;
    const s = makeLayerSummary('payments', 'Layer 4: Payments & Machine Commerce', l4Base, p.checks, archetype.layerWeights.payments, p.isApplicable);
    options.onLayerComplete?.('payments', s);
    return p;
  });

  const [discovery, access, usability, payments] = await Promise.all([
    discoveryPromise,
    accessPromise,
    usabilityPromise,
    paymentsPromise,
  ]);

  // Policy vs. enforcement (reported, 0 pts): robots.txt allows AI agents but the edge refused
  // the scanner. The refusal itself is scored by the anti-crawler gate; this names the mismatch.
  const edgeCheck = robotsEdgeConsistency(discovery, access);
  edgeCheck.measurement = measurementFor(edgeCheck.checkId);
  access.checks.push(edgeCheck);

  // One AI-use policy across robots.txt and response headers (reported, 0 pts; ARS 3.4 S1).
  const signalCheck = contentSignalConsistency(discovery, access);
  signalCheck.measurement = measurementFor(signalCheck.checkId);
  access.checks.push(signalCheck);

  // Checks removed in ARS 3.4 that release decision 4 keeps: reported as never measured, as in 3.3.
  const layerChecks = { discovery: discovery.checks, access: access.checks, usability: usability.checks, payments: payments.checks };
  for (const def of getRestoredChecks()) {
    layerChecks[def.layer].push({
      checkId: def.id,
      status: 'na',
      earnedPoints: 0,
      maxPoints: def.points,
      isBonus: def.isBonus,
      measurement: measurementFor(def.id),
      message: 'Not probed: the scanner cannot measure this check (excluded from the score)',
    });
  }

  // 3. Aggregate all checks
  const allResults: CheckResult[] = [
    ...discovery.checks,
    ...access.checks,
    ...usability.checks,
    ...payments.checks,
  ];

  // 4. Calculate Layer Base Scores & Dynamic Denominator Mathematics
  const l1BaseEarned = computeLayerBase(discovery.checks, archetype.layerWeights.discovery);
  const l2BaseEarned = computeLayerBase(access.checks, archetype.layerWeights.access);
  const l3BaseEarned = archetype.layerWeights.usability > 0 ? computeLayerBase(usability.checks, archetype.layerWeights.usability) : 0;
  const l4BaseEarned = payments.isApplicable ? payments.score : 0;

  const baseEarned = l1BaseEarned + l2BaseEarned + l3BaseEarned + l4BaseEarned;

  // Bonus earned: sum of bonus points for passed bonus checks (excluding payments which is factored into l4BaseEarned via OR-scoring)
  let bonusEarned = 0;
  for (const check of allResults) {
    if (check.status === 'pass' && check.isBonus) {
      const isPayment = check.checkId.startsWith('acp') || check.checkId.startsWith('ucp') || check.checkId.startsWith('ap2') || check.checkId.startsWith('x402') || check.checkId.startsWith('mpp');
      if (!isPayment) {
        bonusEarned += check.earnedPoints;
      }
    }
  }

  const baseDenominator = archetype.baseDenominator || 85;
  const activeDenominator = baseDenominator + bonusEarned;

  // Formula: min(100, round((baseEarned + bonusEarned) / activeDenominator * 100))
  const totalEarned = baseEarned + bonusEarned;
  const rawScore = Math.round((totalEarned / activeDenominator) * 100);
  const uncappedScore = Math.max(0, Math.min(100, rawScore));

  // Gates: failures that stopped retrieval outright in AgentReady.org's controlled experiment
  // (agents refused at the edge, answer only after running JavaScript). Weighted points can't
  // offset them, so any gate caps the score.
  const gates: ScoreGate[] = [];
  for (const [checkId, reason, applies] of GATE_CHECKS) {
    const check = allResults.find((c) => c.checkId === checkId);
    if (check?.status === 'fail' && applies(check)) gates.push({ checkId, reason });
  }
  const score = gates.length ? Math.min(uncappedScore, GATE_SCORE_CAP) : uncappedScore;

  const gradeInfo = getArsGrade(score);

  // 5. Layer Summaries
  const layerSummaries = {
    discovery: makeLayerSummary('discovery', 'Layer 1: Discovery', l1BaseEarned, discovery.checks, archetype.layerWeights.discovery),
    access: makeLayerSummary('access', 'Layer 2: Access & Understanding', l2BaseEarned, access.checks, archetype.layerWeights.access),
    usability: makeLayerSummary('usability', 'Layer 3: Usability & Interoperability', l3BaseEarned, usability.checks, archetype.layerWeights.usability, archetype.layerWeights.usability > 0),
    payments: makeLayerSummary('payments', 'Layer 4: Payments & Machine Commerce', l4BaseEarned, payments.checks, archetype.layerWeights.payments, payments.isApplicable),
  };

  // 6. Actionable Remediations
  const remediations: RemediationSummary[] = [];

  for (const check of allResults) {
    if (check.remediation && (check.status === 'fail' || check.status === 'warn')) {
      remediations.push({
        id: check.checkId,
        // The registry owns each check's layer; id prefixes are not reliable.
        layer: getCheckById(check.checkId)?.layer ?? 'discovery',
        severity: check.status === 'fail' ? 'critical' : 'high',
        title: check.remediation.title,
        description: check.message,
        fixCommand: check.remediation.fixCommand,
        targetFile: check.remediation.file,
        diffSnippet: check.remediation.diffSnippet ? check.remediation.diffSnippet.join('\n') : undefined,
        mcpPrompt: check.remediation.mcpPrompt,
      });
    }
  }

  // Compute ARS 3.1 Decoupled Pillars
  const discBase = layerSummaries.discovery.baseEarned + layerSummaries.access.baseEarned;
  const discBonus = layerSummaries.discovery.bonusEarned + layerSummaries.access.bonusEarned;
  const discMax = layerSummaries.discovery.baseMax + layerSummaries.access.baseMax;
  const discScore = discMax > 0 ? Math.min(100, Math.round(((discBase + discBonus) / (discMax + discBonus)) * 100)) : 0;
  const discGrade = getArsGrade(discScore).grade;

  const runBase = layerSummaries.usability.baseEarned + (layerSummaries.payments.applicable ? layerSummaries.payments.baseEarned : 0);
  const runBonus = layerSummaries.usability.bonusEarned + (layerSummaries.payments.applicable ? layerSummaries.payments.bonusEarned : 0);
  const runMax = layerSummaries.usability.baseMax + (layerSummaries.payments.applicable ? layerSummaries.payments.baseMax : 0);
  const runScore = runMax > 0 ? Math.min(100, Math.round(((runBase + runBonus) / (runMax + runBonus)) * 100)) : 0;
  const runGrade = getArsGrade(runScore).grade;

  // Measured runtime pillar: only base checks whose verdict came from a live response or parsed
  // content, so a scan can't score here on the mere presence of an MCP endpoint or spec file.
  const measuredRuntime = [...usability.checks, ...(payments.isApplicable ? payments.checks : [])].filter(
    (c) => !c.isBonus && (c.measurement === 'live' || c.measurement === 'content') && ['pass', 'warn', 'fail'].includes(c.status)
  );
  const measuredPossible = measuredRuntime.reduce((sum, c) => sum + c.maxPoints, 0);
  const measuredEarned = measuredRuntime.filter((c) => c.status === 'pass').reduce((sum, c) => sum + c.maxPoints, 0);
  const measuredScore = measuredPossible > 0 ? Math.round((measuredEarned / measuredPossible) * 100) : 0;

  const scoredLayers = (Object.keys(layerSummaries) as LayerId[]).filter(
    (id) => layerSummaries[id].applicable && layerSummaries[id].baseMax > 0 && id !== 'payments'
  );
  const coverageTotals = scoredLayers.reduce(
    (acc, id) => {
      const { verified, registered } = layerCoverage(id, layerSummaries[id].checks);
      return { verified: acc.verified + verified, registered: acc.registered + registered };
    },
    { verified: 0, registered: 0 }
  );
  const evidence: ScanEvidenceSummary = {
    targetReachable: access.targetReachable !== false,
    checksRegistered: getAllChecks().length,
    checksEvaluated: allResults.filter((c) => c.status === 'pass' || c.status === 'warn' || c.status === 'fail').length,
    baseCoverage: coverageTotals.registered > 0 ? Math.min(1, coverageTotals.verified / coverageTotals.registered) : 0,
    lowConfidenceLayers: scoredLayers.filter((id) => layerSummaries[id].lowConfidence),
    homepageBlocked: Boolean(access.homepageBlocked),
  };

  const scorecard: Ars3Scorecard = {
    version: ARS_SCORE_VERSION,
    spec,
    score,
    grade: gradeInfo.grade,
    gradeLabel: gradeInfo.label,
    archetype,
    baseEarned,
    bonusEarned,
    totalEarned,
    baseDenominator,
    activeDenominator,
    pillars: {
      discoverability: {
        score: discScore,
        grade: discGrade,
        description:
          'Measures how easily autonomous agents find, parse, and ingest documentation, sitemaps, and machine surfaces without hallucination.',
      },
      runtimeMeasured: {
        score: measuredScore,
        grade: getArsGrade(measuredScore).grade,
        checksCounted: measuredRuntime.length,
        description: 'Runtime pillar from live and content checks only: what the scanner observed MCP servers and API specs actually do.',
      },
      runtimeErgonomics: {
        score: runScore,
        grade: runGrade,
        description:
          'Measures live tool reliability, in-channel error diagnostics, protocol compliance (MCP 2026-07-28), and mutating idempotency.',
      },
    },
    layers: layerSummaries,
    results: allResults,
    remediations,
    evidence,
    gates,
    uncappedScore,
  };

  return { scorecard, discovery, access, usability, payments };
}

/**
 * Backward compatibility wrapper for existing ARS 2.0 callers
 */
export async function runArs2Probes(
  url: string,
  archetypeInput?: Partial<ArchetypeInput>
): Promise<Ars2Scorecard> {
  const { scorecard, discovery, access, usability, payments } = await runArs3ProbesDetailed(url, { archetypeInput });
  // Drop the parsed OpenAPI document: it can be megabytes and callers only need found/url.
  const { spec: _spec, ...openapi } = access.openapi;

  return {
    score: scorecard.score,
    version: scorecard.version,
    grade: scorecard.grade,
    archetype: scorecard.archetype,
    earnedPoints: scorecard.totalEarned,
    activeDenominator: scorecard.activeDenominator,
    layers: {
      discovery: {
        score: scorecard.layers.discovery.totalEarned,
        maxScore: scorecard.layers.discovery.baseMax,
        details: scorecard.layers.discovery.checks.map((c: CheckResult) => c.message),
        data: {
          score: scorecard.layers.discovery.totalEarned,
          baseEarned: scorecard.layers.discovery.baseEarned,
          bonusEarned: scorecard.layers.discovery.bonusEarned,
          checks: scorecard.layers.discovery.checks,
          details: discovery.details,
          robotsPolicy: discovery.robotsPolicy,
          agentRegistries: discovery.agentRegistries,
        },
      },
      access: {
        score: scorecard.layers.access.totalEarned,
        maxScore: scorecard.layers.access.baseMax,
        details: scorecard.layers.access.checks.map((c: CheckResult) => c.message),
        data: {
          targetReachable: access.targetReachable,
          score: scorecard.layers.access.totalEarned,
          baseEarned: scorecard.layers.access.baseEarned,
          bonusEarned: scorecard.layers.access.bonusEarned,
          checks: scorecard.layers.access.checks,
          details: access.details,
          markdownNegotiation: access.markdownNegotiation,
          contentSignalHeaders: access.contentSignalHeaders,
          antiSpa404: access.antiSpa404,
          zeroJsReadability: access.zeroJsReadability,
          openapi,
        },
      },
      usability: {
        score: scorecard.layers.usability.totalEarned,
        maxScore: scorecard.layers.usability.baseMax,
        details: scorecard.layers.usability.checks.map((c: CheckResult) => c.message),
        data: {
          score: scorecard.layers.usability.totalEarned,
          baseEarned: scorecard.layers.usability.baseEarned,
          bonusEarned: scorecard.layers.usability.bonusEarned,
          checks: scorecard.layers.usability.checks,
          details: usability.details,
          mcpServer: usability.mcpServer,
          authHandbook: usability.authHandbook,
          webmcp: usability.webmcp,
        },
      },
      payments: {
        score: scorecard.layers.payments.totalEarned,
        maxScore: scorecard.layers.payments.baseMax,
        applicable: scorecard.layers.payments.applicable,
        details: scorecard.layers.payments.checks.map((c: CheckResult) => c.message),
        data: {
          score: scorecard.layers.payments.totalEarned,
          baseEarned: scorecard.layers.payments.baseEarned,
          bonusEarned: scorecard.layers.payments.bonusEarned,
          isApplicable: scorecard.layers.payments.applicable,
          checks: scorecard.layers.payments.checks,
          details: payments.details,
          x402: payments.x402,
          mpp: payments.mpp,
          ucp: payments.ucp,
          acp: payments.acp,
        },
      },
    },
    remediations: scorecard.remediations,
    results: scorecard.results,
  };
}

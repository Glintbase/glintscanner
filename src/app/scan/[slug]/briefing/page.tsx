import { notFound } from 'next/navigation';
import Link from 'next/link';
import type { Metadata } from 'next';
import { getScanBySlug, deriveCompany } from '@/lib/resolveSlug';
import { getArsGrade } from '@/lib/scanner/shared';
import { classifyArchetype } from '@/lib/scanner/v2/archetype';
import { ALL_CHECKS } from '@/lib/scanner/v2/probes/registry';
import { scoreVersionLabel } from '@/lib/scanHistory';
import BriefingPrintButton from '@/components/scanner/BriefingPrintButton';
import {
  AgentTrajectoryGraphic,
  LayerSpectrumGraphic,
  ProtocolDeclarationMatrix,
  type TrajectoryStage,
  type LayerMetric,
  type ProtocolDeclaration,
} from '@/components/scanner/briefing/BriefingGraphics';
import { ArrowLeft, ArrowRight, CheckCircle2 } from 'lucide-react';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: { slug: string };
  searchParams?: { url?: string; score?: string };
}): Promise<Metadata> {
  let domain = params.slug;
  if (searchParams?.url) {
    try {
      domain = new URL(searchParams.url).hostname.replace(/^www\./, '');
    } catch {}
  }
  return {
    title: `Executive report · ${domain} | Glintbase`,
    description: `Executive AI Agent Readiness report for ${domain}, built from a persisted Glintbase scan.`,
  };
}

export default async function ExecutiveBriefingPage({
  params,
}: {
  params: { slug: string };
}) {
  // 1. Data Retrieval: the briefing only renders persisted scans. It never runs live
  // probes (unauthenticated SSRF / cost amplifier) and never invents a score.
  const dbData = await getScanBySlug(params.slug);
  if (!dbData || !dbData.url) {
    notFound();
  }

  const targetUrl: string = dbData.url;

  // 2. Scorecard Extraction (persisted only)
  const scorecard = dbData.scorecard || dbData.checks?.scorecard;
  const score: number | null = typeof scorecard?.score === 'number'
    ? scorecard.score
    : typeof dbData.score === 'number'
    ? dbData.score
    : null;
  if (score === null) {
    notFound();
  }

  // 3. Domain resolution
  const company = deriveCompany(targetUrl);
  let domain = company.toLowerCase();
  try {
    domain = new URL(targetUrl).hostname.replace(/^www\./, '');
  } catch {}

  const arsGrade: string = (typeof scorecard?.grade === 'string' && scorecard.grade) || getArsGrade(score).grade;
  const archetype = scorecard?.archetype || classifyArchetype({ url: targetUrl });
  const activeDenominator = scorecard?.activeDenominator || archetype?.baseDenominator || 85;

  // 4. Central Registry Check Mapping
  const checkMetaMap = new Map(ALL_CHECKS.map((c) => [c.id, c]));
  const results: any[] = scorecard?.results || [];

  // Enriched check results
  const enrichedResults = results.map((r: any) => {
    const meta = checkMetaMap.get(r.checkId);
    return {
      ...r,
      name: r.name || meta?.name || r.checkId,
      layer: r.layer || meta?.layer || 'discovery',
      maxPoints: r.maxPoints || meta?.points || 1,
      description: meta?.description || r.message,
    };
  });

  const passingChecks = enrichedResults.filter((c) => c.status === 'pass');
  const failingChecks = enrichedResults.filter((c) => c.status !== 'pass' && !c.isBonus);
  const bonusChecks = enrichedResults.filter((c) => c.isBonus && c.status === 'pass');

  // 5. Four Layer Metrics
  const l1Summary = scorecard?.layers?.discovery;
  const l1Earned = l1Summary?.totalEarned ?? l1Summary?.baseEarned ?? 0;
  const l1Max = l1Summary?.baseMax ?? 20;
  const l1Pct = Math.round((l1Earned / (l1Max || 1)) * 100);
  const l1Gaps = failingChecks.filter((c) => c.layer === 'discovery').length;

  const l2Summary = scorecard?.layers?.access;
  const l2Earned = l2Summary?.totalEarned ?? l2Summary?.baseEarned ?? 0;
  const l2Max = l2Summary?.baseMax ?? 30;
  const l2Pct = Math.round((l2Earned / (l2Max || 1)) * 100);
  const l2Gaps = failingChecks.filter((c) => c.layer === 'access').length;

  const l3Summary = scorecard?.layers?.usability;
  const l3Earned = l3Summary?.totalEarned ?? l3Summary?.baseEarned ?? 0;
  const l3Max = l3Summary?.baseMax ?? 35;
  const l3Pct = Math.round((l3Earned / (l3Max || 1)) * 100);
  const l3Gaps = failingChecks.filter((c) => c.layer === 'usability').length;

  const l4Summary = scorecard?.layers?.payments;
  const l4Earned = l4Summary?.totalEarned ?? l4Summary?.baseEarned ?? 0;
  const l4Max = l4Summary?.baseMax ?? 0;
  const l4Pct = l4Max > 0 ? Math.round((l4Earned / l4Max) * 100) : 0;
  const l4Gaps = failingChecks.filter((c) => c.layer === 'payments').length;

  const layerMetrics: LayerMetric[] = [
    {
      name: '01 / Discovery Layer',
      earned: l1Earned,
      max: l1Max,
      pct: l1Pct,
      status: l1Pct >= 70 ? 'Optimal' : l1Pct >= 40 ? 'Moderate' : 'Remediate',
      gaps: l1Gaps,
    },
    {
      name: '02 / Access Layer',
      earned: l2Earned,
      max: l2Max,
      pct: l2Pct,
      status: l2Pct >= 70 ? 'Optimal' : l2Pct >= 40 ? 'Moderate' : 'Remediate',
      gaps: l2Gaps,
    },
    {
      name: '03 / Usability Layer',
      earned: l3Earned,
      max: l3Max,
      pct: l3Pct,
      status: l3Pct >= 70 ? 'Optimal' : l3Pct >= 40 ? 'Moderate' : 'Remediate',
      gaps: l3Gaps,
    },
    {
      name: '04 / Payments Layer',
      earned: l4Earned,
      max: l4Max,
      pct: l4Pct,
      status: l4Max === 0 ? 'Exempt' : l4Pct >= 50 ? 'Optimal' : 'Needs attention',
      gaps: l4Gaps,
    },
  ];

  // 6. Check-based trajectory: derived from persisted check results. No agent is run.
  const findCheck = (...ids: string[]) => enrichedResults.find((c) => ids.includes(c.checkId));
  const robotsCheck = findCheck('robots-ai-policy-quality');
  const llmsCheck = findCheck('llms-txt-exists');
  const openapiCheck = findCheck('openapi-spec');
  const authCheck = findCheck('auth-md-structure', 'oauth-rfc9728-prm');
  const mcpCheck = findCheck('mcp-server-manifest');
  const canaryCheck = findCheck('anti-spa-404');
  const paymentCheck = findCheck('x402-support', 'mpp-support');
  const webmcpCheck = findCheck('webmcp');

  const trajectoryStages: TrajectoryStage[] = [
    {
      step: '01',
      name: 'Discovery',
      protocol: 'robots.txt / llms.txt',
      status:
        robotsCheck?.status === 'pass' && llmsCheck?.status === 'pass'
          ? 'pass'
          : robotsCheck?.status === 'pass' || llmsCheck?.status === 'pass'
          ? 'warn'
          : 'fail',
      diagnostic:
        robotsCheck?.status === 'pass' && llmsCheck?.status === 'pass'
          ? 'AI crawler policy check and /llms.txt check both passed.'
          : robotsCheck?.status === 'pass'
          ? 'AI crawler policy check passed; /llms.txt check did not.'
          : llmsCheck?.status === 'pass'
          ? '/llms.txt check passed; AI crawler policy check did not.'
          : 'Neither the AI crawler policy check nor the /llms.txt check passed.',
    },
    {
      step: '02',
      name: 'Context Ingestion',
      protocol: 'OpenAPI schema',
      status: openapiCheck?.status === 'pass' ? 'pass' : openapiCheck?.status === 'warn' ? 'warn' : 'fail',
      diagnostic:
        openapiCheck?.status === 'pass'
          ? 'An OpenAPI schema was found and parsed.'
          : openapiCheck?.status === 'warn'
          ? 'The OpenAPI check returned a warning; see the matrix below.'
          : 'No parseable OpenAPI schema was found.',
    },
    {
      step: '03',
      name: 'Machine Auth',
      protocol: 'auth.md / RFC 9728',
      status: authCheck?.status === 'pass' ? 'pass' : 'fail',
      diagnostic:
        authCheck?.status === 'pass'
          ? 'A machine-readable auth declaration was found.'
          : 'No machine-readable auth declaration was found.',
    },
    {
      step: '04',
      name: 'Tool Execution',
      protocol: 'MCP / 404 canary',
      status:
        mcpCheck?.status === 'pass' && canaryCheck?.status === 'pass'
          ? 'pass'
          : mcpCheck?.status === 'pass' || canaryCheck?.status === 'pass'
          ? 'warn'
          : 'fail',
      diagnostic:
        mcpCheck?.status === 'pass' && canaryCheck?.status === 'pass'
          ? 'MCP manifest found, and unknown paths return a real 404.'
          : mcpCheck?.status === 'pass'
          ? 'MCP manifest found, but the 404 canary check did not pass.'
          : canaryCheck?.status === 'pass'
          ? 'Unknown paths return a real 404, but no MCP manifest was found.'
          : 'No MCP manifest was found, and the 404 canary check did not pass.',
    },
    {
      step: '05',
      name: 'Settlement',
      protocol: 'x402 / MPP',
      status:
        l4Max === 0
          ? 'na'
          : paymentCheck?.status === 'pass'
          ? 'pass'
          : 'warn',
      diagnostic:
        l4Max === 0
          ? 'Payments layer not applicable to this archetype.'
          : paymentCheck?.status === 'pass'
          ? 'A machine payment declaration (x402 or MPP) was detected.'
          : 'No machine payment declaration was detected.',
    },
  ];

  // 7. Core Protocol Declaration Matrix (status comes from the persisted check; missing = not recorded)
  const statusOf = (check: any, missingAs: ProtocolDeclaration['status'] = 'unknown'): ProtocolDeclaration['status'] =>
    !check ? missingAs : check.status === 'pass' ? 'pass' : check.status === 'warn' ? 'warn' : 'fail';
  const canaryHttp = canaryCheck?.evidence?.canaryStatus;

  const protocolMatrix: ProtocolDeclaration[] = [
    {
      name: 'AI Crawler Permissions',
      pathOrStandard: '/robots.txt',
      status: statusOf(robotsCheck),
      agentImpact: 'Says whether AI crawlers such as ClaudeBot, GPTBot and PerplexityBot may fetch your pages.',
    },
    {
      name: 'LLMs Context Index',
      pathOrStandard: '/llms.txt',
      status: statusOf(llmsCheck),
      agentImpact: 'Gives agents a curated markdown index instead of having to read full HTML pages.',
    },
    {
      name: 'OpenAPI Specification',
      pathOrStandard: '/openapi.json',
      status: statusOf(openapiCheck),
      agentImpact: 'Provides typed endpoints that agents can turn into tool calls.',
    },
    {
      name: 'Machine Auth',
      pathOrStandard: '/.well-known/auth.md',
      status: statusOf(authCheck),
      agentImpact: 'Describes how an agent can obtain credentials without a human login.',
    },
    {
      name: 'Model Context Protocol',
      pathOrStandard: 'MCP server manifest',
      status: statusOf(mcpCheck),
      agentImpact: 'Lets MCP clients such as Claude Desktop and Cursor call tools in your API.',
    },
    {
      name: 'Anti-SPA 404 Canary',
      pathOrStandard: 'random unknown path',
      status: statusOf(canaryCheck),
      httpStatus: typeof canaryHttp === 'number' ? `HTTP ${canaryHttp}` : undefined,
      agentImpact: 'A real 404 for unknown paths stops agents treating an app shell as page content.',
    },
    {
      name: 'WebMCP Client Tools',
      pathOrStandard: 'DOM toolname attributes',
      status: statusOf(webmcpCheck),
      agentImpact: 'Lets browser-resident agents call declared UI actions.',
    },
    {
      name: 'Machine Payment Protocol',
      pathOrStandard: 'HTTP 402 / MPP',
      status: l4Max === 0 ? 'na' : statusOf(paymentCheck),
      agentImpact: 'Lets agents pay for API calls without a human checkout.',
    },
  ];

  // 8. Check counts (measured)
  const scoredChecks = enrichedResults.filter((c) => !c.isBonus && c.status !== 'skipped');
  const scoredPassing = scoredChecks.filter((c) => c.status === 'pass').length;

  // 9. Prioritized Identified Business Risks (Top Failing Checks by Point Impact)
  const prioritizedRisks = [...failingChecks]
    .sort((a, b) => b.maxPoints - a.maxPoints)
    .slice(0, 3);

  // 10. Prioritized Remediation Roadmap (Derived from scorecard remediations or failing checks)
  const failingById = new Map(failingChecks.map((c) => [c.checkId, c]));
  const rawRemediations: any[] = scorecard?.remediations || [];
  const planItems: any[] = rawRemediations.map((rem: any, idx: number) => {
    const matched = failingById.get(rem.id);
    return {
      num: String(idx + 1).padStart(2, '0'),
      title: rem.title,
      layer: rem.layer ? rem.layer.charAt(0).toUpperCase() + rem.layer.slice(1) : 'Discovery',
      targetFile: rem.targetFile || null,
      pointsNum: matched ? matched.maxPoints : null,
      fixCommand: rem.fixCommand || `glintbase remediate ${rem.id}`,
      diffSnippet: rem.diffSnippet,
      desc: rem.description,
    };
  });

  // If scorecard had fewer than 5 remediations, augment with top failing checks
  if (planItems.length < 5 && failingChecks.length > 0) {
    const existingIds = new Set(planItems.map((p) => p.title.toLowerCase()));
    for (const fail of failingChecks) {
      if (planItems.length >= 6) break;
      if (!existingIds.has(fail.name.toLowerCase())) {
        existingIds.add(fail.name.toLowerCase());
        const layerStr = fail.layer.charAt(0).toUpperCase() + fail.layer.slice(1);
        const targetFile = fail.checkId.includes('openapi')
          ? 'public/openapi.json'
          : fail.checkId.includes('llms')
          ? 'public/llms.txt'
          : fail.checkId.includes('auth')
          ? 'public/.well-known/auth.md'
          : fail.checkId.includes('mcp')
          ? 'app/api/mcp/route.ts'
          : fail.checkId.includes('spa') || fail.checkId.includes('404')
          ? 'app/not-found.tsx'
          : fail.checkId.includes('robots')
          ? 'public/robots.txt'
          : null;

        planItems.push({
          num: String(planItems.length + 1).padStart(2, '0'),
          title: `Remediate ${fail.name}`,
          layer: layerStr,
          targetFile,
          pointsNum: fail.maxPoints,
          fixCommand: `glintbase remediate ${fail.checkId}`,
          diffSnippet: null,
          desc: fail.description || fail.message,
        });
      }
    }
  }

  // Points at stake: registry points of the failing checks behind the listed fixes.
  // Not a projected score: the final score also depends on layer weights, bonuses and gates.
  const shownPlanItems = planItems.slice(0, 5);
  const pointsAtStake = shownPlanItems.reduce((sum, item) => sum + (item.pointsNum || 0), 0);

  // Dates and version come from the persisted scan, not from the time of viewing.
  const scannedAt = dbData.created_at ? new Date(dbData.created_at) : null;
  const scannedAtValid = scannedAt && !Number.isNaN(scannedAt.getTime()) ? scannedAt : null;
  const scanDateFormatted = scannedAtValid
    ? scannedAtValid.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
    : 'date not recorded';
  const scanDateShort = scannedAtValid
    ? scannedAtValid.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
    : 'not recorded';
  const versionLabel = scoreVersionLabel(dbData.score_version);
  const runningHeader = `Executive report · ${domain} | Glintbase ${versionLabel}`;

  return (
    <div className="min-h-screen bg-[#F7F6F3] text-stone-900 font-sans print:bg-white">
      {/* Strict CSS Print Layout Styles */}
      <style
        dangerouslySetInnerHTML={{
          __html: `
        @media print {
          @page {
            size: A4 portrait;
            margin: 0.8cm 1.2cm;
          }
          body {
            background-color: #FFFFFF !important;
            color: #1C1917 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .print-page {
            page-break-after: always !important;
            break-after: page !important;
            min-height: 275mm !important;
            display: flex !important;
            flex-direction: column !important;
            justify-content: space-between !important;
            padding: 0 !important;
            margin: 0 !important;
            box-shadow: none !important;
            border: none !important;
          }
          .print-page:last-child {
            page-break-after: avoid !important;
            break-after: avoid !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `,
        }}
      />

      {/* Screen Floating Action Bar */}
      <header className="sticky top-0 z-50 bg-white/95 backdrop-blur border-b border-stone-200 px-6 py-3.5 flex items-center justify-between no-print shadow-xs">
        <Link
          href={`/scan/${params.slug}`}
          className="inline-flex items-center gap-2 text-xs font-semibold text-stone-600 hover:text-stone-900 transition"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Scan Results</span>
        </Link>
        <div className="flex items-center gap-3">
          <span className="text-xs font-mono text-stone-500 hidden sm:inline">
            A4 Executive Briefing · {versionLabel}
          </span>
          <BriefingPrintButton url={targetUrl} score={score} companySlug={params.slug} />
        </div>
      </header>

      {/* Document Canvas */}
      <main className="max-w-[210mm] mx-auto py-8 sm:py-12 px-2 sm:px-0 space-y-12 print:py-0 print:space-y-0">
        {/* =========================================================================
            PAGE 1: Executive Title, ARS Master Scorecard, & 4-Layer Spectrum
           ========================================================================= */}
        <section className="print-page bg-white p-8 sm:p-12 rounded-xl shadow-xs border border-stone-200/90 flex flex-col justify-between">
          <div className="space-y-6">
            {/* Header & Metadata */}
            <div className="space-y-3 border-b border-stone-200 pb-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-4 h-4 rounded-xs bg-[#FF3300] flex items-center justify-center text-white font-mono text-[9px] font-black">
                    G
                  </div>
                  <span className="text-[10px] font-mono tracking-[0.2em] uppercase text-stone-500 font-bold">
                    EXECUTIVE AUDIT REPORT · {versionLabel.toUpperCase()}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[10px] font-mono text-stone-600 bg-stone-50 px-2 py-0.5 rounded border border-stone-200 font-bold">
                  PERSISTED SCAN
                </div>
              </div>

              <div>
                <h1 className="text-3xl sm:text-4xl font-serif font-normal text-stone-900 tracking-tight">
                  {domain}
                </h1>
                <div className="text-xs font-mono text-stone-500 pt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span>Target: {targetUrl}</span>
                  <span>•</span>
                  <span>Archetype: {archetype?.label || 'Developer Platform'}</span>
                  <span>•</span>
                  <span>Scanned: {scanDateFormatted}</span>
                </div>
              </div>
            </div>

            {/* Executive Calibrated Narrative */}
            <div className="space-y-2 text-stone-700 leading-relaxed font-sans text-xs sm:text-sm">
              <p>
                This executive briefing summarises a persisted Glintbase scan of <strong>{domain}</strong>,
                scored under <strong>{versionLabel}</strong>. The scan runs deterministic probes for the
                machine-readable files and endpoints that AI agents (such as Claude Code, Cursor and
                ChatGPT) use to discover, authenticate against and call a service. It does not run an
                agent against your site.
              </p>
              <p>
                {score >= 80 ? (
                  <>
                    <strong>{domain}</strong> passes most of the checks: the core machine-readable
                    declarations, such as schemas and discovery files, are in place.
                  </>
                ) : score >= 60 ? (
                  <>
                    <strong>{domain}</strong> passes many of the discovery checks, but has gaps in
                    machine authentication or tool access. The plan on the last page lists the failing
                    checks with the most points first.
                  </>
                ) : score >= 40 ? (
                  <>
                    <strong>{domain}</strong> is mostly built for human visitors. Several machine-readable
                    declarations are missing, so an agent would have to read HTML pages to find what it needs.
                  </>
                ) : (
                  <>
                    <strong>{domain}</strong> is missing most machine-readable declarations, including
                    OpenAPI definitions, machine authentication files and context catalogs.
                  </>
                )}
              </p>
            </div>

            {/* Key Metric Bento Cards (4 Asymmetric Cards) */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {/* Card 1: Score */}
              <div className="border border-stone-200/90 rounded-lg p-4 bg-white space-y-1">
                <div className="text-[10px] font-mono uppercase tracking-wider text-stone-400 font-bold">
                  AGENT READINESS
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl sm:text-4xl font-mono font-black text-stone-900">
                    {score}
                  </span>
                  <span className="text-xs font-mono font-bold text-stone-400">/100</span>
                  <span className="text-xs font-mono font-bold px-1.5 py-0.5 rounded bg-stone-100 border border-stone-200 text-stone-800 ml-auto">
                    {arsGrade}
                  </span>
                </div>
                <div className="text-[10px] font-mono text-stone-500 pt-1 border-t border-stone-100">
                  D_active: {activeDenominator} pts
                </div>
              </div>

              {/* Card 2: Checks passed */}
              <div className="border border-stone-200/90 rounded-lg p-4 bg-white space-y-1">
                <div className="text-[10px] font-mono uppercase tracking-wider text-stone-400 font-bold">
                  CHECKS PASSED
                </div>
                <div className="text-3xl sm:text-4xl font-mono font-black text-stone-900">
                  {scoredPassing}
                </div>
                <div className="text-[10px] font-mono text-stone-500 pt-1 border-t border-stone-100">
                  of {scoredChecks.length} scored checks
                </div>
              </div>

              {/* Card 3: Failing checks */}
              <div className="border border-stone-200/90 rounded-lg p-4 bg-white space-y-1">
                <div className="text-[10px] font-mono uppercase tracking-wider text-stone-400 font-bold">
                  FAILING CHECKS
                </div>
                <div className="text-3xl sm:text-4xl font-mono font-black text-stone-900">
                  {failingChecks.length}
                </div>
                <div className="text-[10px] font-mono text-stone-500 pt-1 border-t border-stone-100">
                  not passing in this scan
                </div>
              </div>

              {/* Card 4: Scan date */}
              <div className="border border-stone-200/90 rounded-lg p-4 bg-white space-y-1">
                <div className="text-[10px] font-mono uppercase tracking-wider text-stone-400 font-bold">
                  SCANNED
                </div>
                <div className="text-lg sm:text-xl font-mono font-black text-stone-900 leading-tight pt-2">
                  {scanDateShort}
                </div>
                <div className="text-[10px] font-mono text-stone-500 pt-1 border-t border-stone-100">
                  {versionLabel}
                </div>
              </div>
            </div>

            {/* Visual Graphic: 4-Layer Spectrum Graphic */}
            <LayerSpectrumGraphic layers={layerMetrics} />
          </div>

          {/* Running Footer Page 1 */}
          <footer className="pt-4 mt-6 border-t border-stone-200 flex items-center justify-between text-[10px] font-mono text-stone-400">
            <span>https://scan.glintbase.dev/scan/{params.slug}</span>
            <span>1/4</span>
          </footer>
        </section>

        {/* =========================================================================
            PAGE 2: Deep Diagnostics & Agent Trajectory Trace
           ========================================================================= */}
        <section className="print-page bg-white p-8 sm:p-12 rounded-xl shadow-xs border border-stone-200/90 flex flex-col justify-between">
          <div className="space-y-6">
            {/* Running Header */}
            <div className="border-b border-stone-100 pb-2 flex items-center justify-between text-[9px] font-mono text-stone-400 uppercase">
              <span>Scanned {scanDateShort}</span>
              <span>{runningHeader}</span>
            </div>

            {/* Section 01: Agent Interaction Trajectory */}
            <div className="space-y-3">
              <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-stone-400 font-bold">
                01 / CHECK-BASED TRAJECTORY
              </div>
              <h2 className="text-2xl sm:text-3xl font-serif font-normal text-stone-900">
                Which agent steps your declarations support
              </h2>
              <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                An agent working with your service typically needs five things: to find you, read your
                API, authenticate, call tools and, where relevant, pay. Each stage below is derived from
                the scan's check results for that step. No agent was run to produce it.
              </p>

              {/* Trajectory Graphic */}
              <AgentTrajectoryGraphic stages={trajectoryStages} />
            </div>

            {/* Section 02: Core Protocol Matrix */}
            <div className="space-y-3 pt-2">
              <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-stone-400 font-bold">
                02 / TECHNICAL DECLARATION AUDIT
              </div>
              <h3 className="text-lg font-serif font-normal text-stone-900">
                Open protocol verification results
              </h3>
              <ProtocolDeclarationMatrix protocols={protocolMatrix} />
            </div>
          </div>

          {/* Running Footer Page 2 */}
          <footer className="pt-4 mt-6 border-t border-stone-200 flex items-center justify-between text-[10px] font-mono text-stone-400">
            <span>https://scan.glintbase.dev/scan/{params.slug}</span>
            <span>2/4</span>
          </footer>
        </section>

        {/* =========================================================================
            PAGE 3: Existing Strengths, Failing Checks & Live Race Link
           ========================================================================= */}
        <section className="print-page bg-white p-8 sm:p-12 rounded-xl shadow-xs border border-stone-200/90 flex flex-col justify-between">
          <div className="space-y-6">
            {/* Running Header */}
            <div className="border-b border-stone-100 pb-2 flex items-center justify-between text-[9px] font-mono text-stone-400 uppercase">
              <span>Scanned {scanDateShort}</span>
              <span>{runningHeader}</span>
            </div>

            {/* Section 03: What Already Works (Passing Checks) */}
            <div className="space-y-3">
              <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-stone-400 font-bold">
                03 / EXISTING STRENGTHS
              </div>
              <h3 className="text-lg font-serif font-normal text-stone-900">
                Checks that passed in this scan
              </h3>
              <div className="border border-stone-200 rounded-lg p-4 bg-white">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                  {passingChecks.length === 0 && (
                    <p className="text-stone-500">No checks passed in this scan.</p>
                  )}
                  {passingChecks.slice(0, 8).map((c, i) => (
                    <div key={i} className="flex items-start gap-2 text-stone-700">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-semibold text-stone-900">{c.name}</span>
                        <p className="text-[10px] text-stone-500 line-clamp-1">
                          {c.description}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Section 04: Failing checks */}
            <div className="space-y-4 pt-2">
              <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-stone-400 font-bold">
                04 / FAILING CHECKS
              </div>
              <h2 className="text-2xl sm:text-3xl font-serif font-normal text-stone-900">
                The failing checks worth the most points
              </h2>
              <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                These are the failing checks with the highest point values in this scan. Each one is a
                declaration an agent would otherwise have to work around by reading HTML or asking a human.
              </p>

              {/* Detailed Risk Items */}
              <div className="space-y-3">
                {prioritizedRisks.length === 0 && (
                  <p className="text-xs text-stone-500 border border-stone-200 rounded-lg p-4">
                    No scored checks failed in this scan.
                  </p>
                )}
                {prioritizedRisks.map((risk, idx) => (
                  <div
                    key={idx}
                    className="border border-stone-200/90 rounded-lg p-4 bg-white flex items-start gap-4"
                  >
                    <div className="text-3xl font-mono font-bold text-stone-300 select-none shrink-0 w-10">
                      0{idx + 1}
                    </div>
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-serif font-bold text-stone-900 text-sm sm:text-base">
                          {risk.name}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-[9px] font-mono uppercase font-bold text-stone-500 bg-stone-100 px-1.5 py-0.5 rounded border border-stone-200">
                            Layer {risk.layer}
                          </span>
                          <span className="text-[9px] font-mono font-bold text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200">
                            -{risk.maxPoints}.0 pts
                          </span>
                        </div>
                      </div>
                      <p className="text-xs text-stone-600 leading-relaxed font-sans">
                        {risk.description || risk.message}
                      </p>
                      <div className="text-[10px] font-mono text-stone-500 pt-1">
                        Diagnostic: {risk.message}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Measured agent behaviour lives in the live race, not in this report */}
            <div className="border border-stone-200 rounded-lg p-4 bg-stone-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="text-[10px] font-mono uppercase tracking-wider text-stone-400 font-bold">
                  TOKENS, TIME AND SUCCESS RATE
                </div>
                <p className="text-xs text-stone-600 leading-relaxed">
                  This report does not measure agent token use, latency or failure rates. To see real
                  agents attempt a task on {domain}, with measured steps and timings, run a live race.
                </p>
              </div>
              <Link
                href={`/race?site=${encodeURIComponent(targetUrl)}`}
                className="no-print inline-flex items-center justify-center gap-1.5 shrink-0 text-xs font-semibold text-white bg-stone-900 hover:bg-stone-700 rounded-md px-3 py-2 transition"
              >
                Run a live race
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          {/* Running Footer Page 3 */}
          <footer className="pt-4 mt-6 border-t border-stone-200 flex items-center justify-between text-[10px] font-mono text-stone-400">
            <span>https://scan.glintbase.dev/scan/{params.slug}</span>
            <span>3/4</span>
          </footer>
        </section>

        {/* =========================================================================
            PAGE 4: Prioritized Engineering Plan & Methodology
           ========================================================================= */}
        <section className="print-page bg-white p-8 sm:p-12 rounded-xl shadow-xs border border-stone-200/90 flex flex-col justify-between">
          <div className="space-y-5">
            {/* Running Header */}
            <div className="border-b border-stone-100 pb-2 flex items-center justify-between text-[9px] font-mono text-stone-400 uppercase">
              <span>Scanned {scanDateShort}</span>
              <span>{runningHeader}</span>
            </div>

            {/* Section 05: Prioritized Remediation Roadmap */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-stone-400 font-bold">
                    05 / THE REMEDIATION PLAN
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-serif font-normal text-stone-900">
                    Targeted engineering actions
                  </h2>
                </div>
                <div className="text-right font-mono text-xs">
                  <div className="text-stone-400 text-[10px] uppercase">CHECK POINTS AT STAKE</div>
                  <div className="font-bold text-emerald-600">
                    {pointsAtStake} of {activeDenominator} pts
                  </div>
                </div>
              </div>

              {/* Concrete Plan Cards */}
              <div className="space-y-2.5">
                {shownPlanItems.length === 0 && (
                  <p className="text-xs text-stone-500 border border-stone-200 rounded-lg p-3.5">
                    No remediations are listed for this scan.
                  </p>
                )}
                {shownPlanItems.map((item, idx) => (
                  <div
                    key={idx}
                    className="border border-stone-200/90 rounded-lg p-3.5 bg-white flex items-start gap-3"
                  >
                    <div className="text-lg font-mono font-bold text-stone-300 select-none shrink-0 w-7">
                      {item.num}
                    </div>
                    <div className="space-y-1 flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="font-serif font-bold text-stone-900 text-xs sm:text-sm">
                            {item.title}
                          </span>
                          <span className="text-[9px] font-mono text-stone-400">
                            ({item.layer})
                          </span>
                        </div>
                        {item.pointsNum ? (
                          <span className="text-[9px] font-mono font-bold text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 shrink-0">
                            {item.pointsNum} pts
                          </span>
                        ) : null}
                      </div>

                      {item.targetFile ? (
                        <div className="text-[11px] font-mono text-stone-500 flex items-center gap-2">
                          <span>Target file:</span>
                          <code className="text-stone-800 bg-stone-100 px-1 py-0.2 rounded text-[10px]">
                            {item.targetFile}
                          </code>
                        </div>
                      ) : null}

                      <p className="text-[11px] text-stone-600 leading-snug">
                        {item.desc}
                      </p>

                      {item.fixCommand && (
                        <div className="pt-1">
                          <code className="text-[10px] font-mono text-stone-700 bg-stone-50 border border-stone-200 px-2 py-0.5 rounded block truncate">
                            $ {item.fixCommand}
                          </code>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-[10px] font-mono text-stone-400 leading-snug">
                Points at stake is the sum of registry points for the failing checks behind these fixes,
                out of this scan&apos;s active denominator. It is not a projected score: the final score
                also depends on layer weights, bonus checks and score caps.
              </p>
            </div>

            {/* Section 06: Methodology */}
            <div className="border-t border-stone-200 pt-4 space-y-2 text-stone-500 font-sans text-[11px]">
              <div className="text-[10px] font-mono uppercase tracking-wider text-stone-400 font-bold">
                06 / METHODOLOGY
              </div>
              <p className="leading-relaxed">
                The Glintbase Agent Readiness Score is computed from deterministic probes of declared
                files and endpoints (robots.txt, llms.txt, OpenAPI, auth.md, MCP and others). Each check
                has fixed points in the public check registry. Layers that do not apply to the site&apos;s
                archetype are excluded from the denominator. This report shows only values recorded in
                the scan; it does not estimate agent cost, latency or success rates.
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px] font-mono text-stone-400">
                <span>Scoring model: {versionLabel}</span>
                <span>Automated CI/CD Remediation: glintbase.dev/docs/ci</span>
              </div>
            </div>
          </div>

          {/* Running Footer Page 4 */}
          <footer className="pt-4 mt-4 border-t border-stone-200 flex items-center justify-between text-[10px] font-mono text-stone-400">
            <span>https://scan.glintbase.dev/scan/{params.slug}</span>
            <span>4/4</span>
          </footer>
        </section>
      </main>
    </div>
  );
}

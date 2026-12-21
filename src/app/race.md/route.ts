import { markdownResponse } from '@/lib/agentFiles/markdown';
import { raceMarkdown } from '@/lib/agentFiles/pages';
import { simServiceConfigured } from '@/lib/sim/serviceClient';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Live Agent Race page as Markdown (/race.md), with the same availability check as /race. */
export function GET() {
  return markdownResponse(raceMarkdown(simServiceConfigured()), '/race.md', { cache: 'no-store' });
}

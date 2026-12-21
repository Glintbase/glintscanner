import { markdownResponse } from '@/lib/agentFiles/markdown';
import { simulateMarkdown } from '@/lib/agentFiles/pages';

export const dynamic = 'force-static';

/** Simulate page as Markdown (/simulate.md; also served for `Accept: text/markdown` by the middleware). */
export function GET() {
  return markdownResponse(simulateMarkdown(), '/simulate.md');
}

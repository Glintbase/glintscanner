import { markdownResponse } from '@/lib/agentFiles/markdown';
import { toolsMarkdown } from '@/lib/agentFiles/pages';

export const dynamic = 'force-static';

/** Developer tools page as Markdown (/tools.md; also served for `Accept: text/markdown` by the middleware). */
export function GET() {
  return markdownResponse(toolsMarkdown(), '/tools.md');
}

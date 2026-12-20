import { markdownResponse } from '@/lib/agentFiles/markdown';
import { mcpMarkdown } from '@/lib/agentFiles/pages';

export const dynamic = 'force-static';

/** MCP gateway page as Markdown (/mcp.md; also served for `Accept: text/markdown` by the middleware). */
export function GET() {
  return markdownResponse(mcpMarkdown(), '/mcp.md');
}

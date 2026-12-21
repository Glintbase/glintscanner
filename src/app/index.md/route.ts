import { markdownResponse } from '@/lib/agentFiles/markdown';
import { homeMarkdown } from '@/lib/agentFiles/pages';

export const dynamic = 'force-static';

/** Home page as Markdown (/index.md; also served for `Accept: text/markdown` by the middleware). */
export function GET() {
  return markdownResponse(homeMarkdown(), '/index.md');
}

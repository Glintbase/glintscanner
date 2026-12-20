import { markdownResponse } from '@/lib/agentFiles/markdown';
import { leaderboardMarkdown } from '@/lib/agentFiles/pages';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { fetchLeaderboardScanRows, rankLeaderboard, type RankedLeaderboardEntry } from '@/lib/leaderboardRows';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * The leaderboard as Markdown (/leaderboard.md). Same query and ranking as /leaderboard
 * (fetchLeaderboardScanRows + rankLeaderboard), never a hard-coded copy.
 */
export async function GET() {
  let entries: RankedLeaderboardEntry[] = [];
  let failed = false;
  try {
    const { data, error } = await fetchLeaderboardScanRows(createServerSupabaseClient());
    if (error) failed = true;
    else entries = rankLeaderboard(data);
  } catch (err) {
    console.error('Leaderboard markdown fetch error:', err);
    failed = true;
  }
  return markdownResponse(leaderboardMarkdown(entries, new Date(), failed), '/leaderboard.md', {
    cache: failed ? 'no-store' : 'public, max-age=60, s-maxage=60',
    status: failed ? 503 : 200,
  });
}

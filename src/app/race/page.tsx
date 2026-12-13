import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import RaceStart from '@/components/race/RaceStart';
import { simServiceConfigured } from '@/lib/sim/serviceClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Agent Race',
  description:
    'Give Claude Code, OpenCode and Codex the same task on your site and watch them work live: every request, every dead end, the cost, and whether the answer is backed by a page they read.',
  openGraph: {
    title: 'Agent Race — Glintbase',
    description: 'Real AI agents, same task, your site. Watch them race live.',
    url: 'https://scan.glintbase.dev/race',
    siteName: 'Glintbase Scanner',
  },
};

export default function RacePage({ searchParams }: { searchParams: { site?: string; url?: string } }) {
  const available = simServiceConfigured();
  return (
    <main className="flex-1 flex flex-col items-center pt-20 pb-20 px-4 sm:px-6 w-full min-h-screen bg-[#0A0A0B]">
      <div className="w-full max-w-3xl mb-6">
        <Link
          href="/simulate"
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-white/[0.08] bg-[#121214] hover:bg-[#18181B] text-white/60 hover:text-white text-xs font-mono uppercase tracking-wider"
        >
          <ArrowLeft size={13} className="text-[#FF3300]" />
          <span>Back to Simulate</span>
        </Link>
      </div>
      {available ? (
        <RaceStart initialSite={searchParams.site || searchParams.url || ''} />
      ) : (
        <div className="w-full max-w-3xl bg-[#121214] border border-white/[0.08] rounded-2xl p-8 space-y-2">
          <h1 className="text-2xl font-serif text-stone-100">Live agent races are coming soon</h1>
          <p className="text-sm text-stone-400">
            The race service isn&apos;t switched on here yet. Meanwhile, the <Link href="/simulate" className="text-white underline">navigation probe</Link> runs without it.
          </p>
        </div>
      )}
    </main>
  );
}

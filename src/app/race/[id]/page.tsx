import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import RaceView from '@/components/race/RaceView';
import { RACE_ID_RE } from '@/lib/sim/serviceClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Agent Race',
  description: 'Real AI agents given the same task on the same site, recorded request by request.',
  robots: { index: false },
};

export default function RaceDetailPage({ params }: { params: { id: string } }) {
  if (!RACE_ID_RE.test(params.id)) notFound();
  return (
    <main className="flex-1 flex flex-col items-center pt-20 pb-20 px-4 sm:px-6 w-full min-h-screen bg-[#0A0A0B]">
      <div className="w-full max-w-6xl mb-5 flex items-center justify-between">
        <Link
          href="/race"
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-white/[0.08] bg-[#121214] hover:bg-[#18181B] text-white/60 hover:text-white text-xs font-mono uppercase tracking-wider"
        >
          <ArrowLeft size={13} className="text-[#FF3300]" />
          <span>New race</span>
        </Link>
      </div>
      <RaceView raceId={params.id} />
    </main>
  );
}

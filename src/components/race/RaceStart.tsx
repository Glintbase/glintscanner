"use client";

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Loader2 } from 'lucide-react';

const PRESETS = [
  'How do I authenticate to the API?',
  'What are the rate limits, and what happens when I exceed them?',
  'How do I install the SDK and make a first request?',
  'Is there a free plan, and what does it include?',
];

const AGENTS = ['Claude Code', 'OpenCode', 'Codex CLI (via gateway)'];

export default function RaceStart({ initialSite = '' }: { initialSite?: string }) {
  const router = useRouter();
  const [site, setSite] = useState(initialSite);
  const [intent, setIntent] = useState(PRESETS[0]);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/race', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ site, intent, email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.raceId) {
        setError(data.error || `Could not start the race (HTTP ${res.status}).`);
        setBusy(false);
        return;
      }
      router.push(`/race/${data.raceId}`);
    } catch {
      setError('Network error. Try again.');
      setBusy(false);
    }
  };

  const field = 'w-full bg-[#18181B] border border-white/[0.1] focus:border-[#FF3300] rounded-xl px-4 py-3 text-sm font-mono text-white focus:outline-none';

  return (
    <form onSubmit={submit} className="w-full max-w-3xl mx-auto bg-[#121214] border border-white/[0.08] rounded-2xl p-6 sm:p-8 space-y-6">
      <div className="space-y-2">
        <h1 className="text-2xl sm:text-3xl font-serif text-stone-100 leading-tight">Watch real AI agents use your site</h1>
        <p className="text-sm text-stone-400 leading-relaxed">
          {AGENTS.join(', ')} each get the same task and start at your site, in their own sandbox, all on Claude Haiku 5.5. You see every request they make, where they get stuck, what
          it costs, and whether their answer is backed by a page they actually read.
        </p>
      </div>

      <label className="block space-y-2">
        <span className="text-xs font-mono uppercase font-bold text-stone-300">1. Website</span>
        <input className={field} value={site} onChange={(e) => setSite(e.target.value)} placeholder="https://docs.example.com" required />
      </label>

      <div className="space-y-2">
        <label className="block space-y-2">
          <span className="text-xs font-mono uppercase font-bold text-stone-300">2. Task for the agents</span>
          <textarea className={`${field} leading-relaxed`} rows={2} maxLength={300} value={intent} onChange={(e) => setIntent(e.target.value)} required />
        </label>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setIntent(p)}
              className="text-[11px] font-mono text-stone-400 hover:text-white bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.08] rounded-lg px-3 py-1.5 cursor-pointer text-left"
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      <label className="block space-y-2">
        <span className="text-xs font-mono uppercase font-bold text-stone-300">3. Your email</span>
        <input className={field} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" required autoComplete="email" />
        <span className="block text-[11px] text-stone-500">
          Live races cost real money to run, so each email gets 2 a day. A race someone already ran on the same site and task in the last 24 hours opens instantly and doesn&apos;t count.
        </span>
      </label>

      {error && <p className="text-sm text-red-400">{error}</p>}

      <button
        type="submit"
        disabled={busy}
        className="w-full bg-[#FF3300] hover:bg-[#FF3300]/90 text-white font-mono text-sm font-bold uppercase tracking-wider py-4 rounded-xl transition active:scale-[0.98] cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
        <span>{busy ? 'Starting…' : 'Start the race'}</span>
        {!busy && <ArrowRight className="w-4 h-4" />}
      </button>
    </form>
  );
}

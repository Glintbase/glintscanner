# ARS 3.4 trial rescan, 2026-12-19: `ars-3.3.1` vs `ars-3.4.0`

**Run:** 2026-12-19, from one machine, both versions back to back, read-only (`scripts/rescan-leaderboard.ts` without `--apply`; nothing was saved).
**Baseline:** `ars-3.3.1` from `origin/main` (`--force`). **New:** `ars-3.4.0` from `feat/ars-3.4` with the release decisions of 2026-12-17: protocol-only MCP probing (no `tools/call`), ARD plain JSON counted with a warning, user agent `GlintbaseScanner/3.6`, the notProbed audit as decided, signing on (no key on the trial machine, so unsigned).
**Scope:** 117 leaderboard companies today; 114 scored on both versions; 3 failed on at least one (listed in `scores.csv`).

Per the methodology, 3.4 scores are never published side by side with 3.3 scores. This file exists to review the release before `--apply`. The previous trial (2026-11-14) is in [`../ars-3.4-dry-run/`](../ars-3.4-dry-run/).

## Summary

| | `ars-3.3.1` | `ars-3.4.0` |
|---|---:|---:|
| Mean score | 51.6 | 54.7 |
| Median score | 47 | 59 |
| Mean base coverage | 56% | 70% |
| Companies capped by a gate | 34 | 19 |
| Grades | A+ 0, A 1, B 33, C 18, D 48, F 14 | A+ 0, A 1, B 43, C 19, D 40, F 11 |

- **Median change:** 0 points; **mean change:** +3.1.
- **Direction:** 42 up, 56 unchanged, 16 down.
- **Change distribution:** -9: 1, -7: 1, -6: 1, -4: 1, -2: 1, -1: 11, 0: 56, +1: 20, +2: 2, +4: 2, +6: 1, +7: 2, +9: 1, +10: 1, +12: 1, +14: 2, +17: 1, +26: 1, +27: 1, +28: 2, +29: 2, +30: 1, +32: 1, +37: 1.
- **Grade moves:** D → B (9), F → D (3), C → B (2), D → C (2), B → C (1); 97 companies keep their grade.
- **False bot-challenge gate lifted** (fail on 3.3.1, pass on 3.4.0): 15 companies: openai.com (+4), skild.ai (+9), hippocraticai.com (+10), emergent.sh (+12), writer.com (+14), dodopayments.com (+17), electricwheelchairshop.com (+26), ohelenlashes.com (+27), arcade.dev (+28), replit.com (+28), anywellshop.com (+29), sarvam.ai (+29), coreweave.com (+30), comfy.org (+32), openrouter.ai (+37).
- **Everyone else** (99 companies): -9 to +14, mean +0.23.
- **Archetype changes:** electricwheelchairshop.com (devtool → ecommerce), ohelenlashes.com (devtool → ecommerce), anywellshop.com (devtool → ecommerce).
- **Cause of each move** (`cause` column): rubric 15, mixed 41, noise 2, none 0, among 58 companies that moved. *rubric*: only checks whose rules changed in 3.4 moved (or the gate fix / archetype). *noise*: only checks with unchanged rules moved (latency, a page that timed out once, a robots.txt fetch). *mixed*: both.

## Compared with the 2026-11-14 trial

- **Leaderboard:** 106 companies scored on both versions on Nov 14, 114 today; 105 in both trials. New since Nov 14: supabase.com, kaggle.com, thumbgate.ai, tinybird.co, composio.dev, runlayer.com, svix.com, iiservz.com, arcade.dev. No longer scored: meritsdata.com.
- **Nov 14:** median 47 → 55, mean 49.9 → 52.4. **Today:** median 47 → 59, mean 51.6 → 54.7.
- **Change differs by 3+ points from Nov 14:** runwayml.com (Nov 14 +1, now -9), stripe.com (Nov 14 0, now -7), decagon.ai (Nov 14 0, now -6), exa.ai (Nov 14 +1, now -2), ollama.com (Nov 14 -3, now 0), arrivl.ai (Nov 14 -2, now +1), bolt.new (Nov 14 0, now +4), openai.com (Nov 14 0, now +4), windsurf.com (Nov 14 0, now +6), llamaindex.ai (Nov 14 0, now +7), nvidia.com (Nov 14 +2, now +14), writer.com (Nov 14 0, now +14), sarvam.ai (Nov 14 +23, now +29).
- **3.4.0 grade differs from Nov 14:** stripe.com (B → C), ai.meta.com (F → D), mailtrap.io (C → B), cohere.com (C → B), modal.com (D → B), v0.app (C → F), tastelabs.com (D → B), bolt.new (D → C), openai.com (F → D), writer.com (F → D).

## Biggest movers and why

| Company | 3.3.1 | 3.4.0 | Δ | Cause | Score-moving changes |
|---|---:|---:|---:|---|---|
| openrouter.ai | 47 D | 84 B | +37 | mixed | gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); mcp-error-reporting pass→skip (2 base); page-token-budget skip→pass (1 base) |
| comfy.org | 47 D | 79 B | +32 | mixed | gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); mcp-error-reporting pass→skip (2 base); page-token-budget skip→pass (1 base) |
| coreweave.com | 47 D | 77 B | +30 | mixed | gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); mcp-error-reporting pass→skip (2 base); page-token-budget skip→pass (1 base) |
| anywellshop.com | 47 D | 76 B | +29 | mixed | archetype devtool→ecommerce (layer weights); gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); mcp-error-reporting pass→skip (2 base) |
| sarvam.ai | 47 D | 76 B | +29 | mixed | gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); mcp-error-reporting pass→skip (2 base); page-token-budget skip→pass (1 base) |
| arcade.dev | 47 D | 75 B | +28 | mixed | gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); mcp-error-reporting pass→skip (2 base); page-token-budget skip→pass (1 base) |
| replit.com | 47 D | 75 B | +28 | mixed | gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); mcp-error-reporting pass→skip (2 base); page-token-budget skip→pass (1 base) |
| ohelenlashes.com | 47 D | 74 B | +27 | mixed | archetype devtool→ecommerce (layer weights); gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); mcp-error-reporting pass→skip (2 base) |
| electricwheelchairshop.com | 47 D | 73 B | +26 | mixed | archetype devtool→ecommerce (layer weights); gates: [anti-crawler-challenge-free] → [none]; mcp-error-reporting pass→skip (2 base); page-token-budget skip→pass (1 base) |
| dodopayments.com | 47 D | 64 C | +17 | mixed | gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); page-token-budget skip→pass (1 base); code-fence-validity skip→pass (1 base) |
| nvidia.com | 27 F | 41 D | +14 | mixed | content-no-js skip→pass (3 base); anti-crawler-challenge-free skip→pass (2 base); page-token-budget skip→pass (1 base); code-fence-validity skip→pass (1 base) |
| writer.com | 28 D | 42 D | +14 | mixed | gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); page-token-budget skip→pass (1 base); code-fence-validity skip→pass (1 base) |
| emergent.sh | 47 D | 59 C | +12 | mixed | gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); page-token-budget skip→pass (1 base); code-fence-validity skip→pass (1 base) |
| hippocraticai.com | 20 F | 30 D | +10 | mixed | gates: [anti-crawler-challenge-free] → [none]; page-token-budget skip→pass (1 base); code-fence-validity skip→pass (1 base); compression-gzip-br skip→pass (1 base) |
| runwayml.com | 67 C | 58 C | -9 | mixed | auth-bearer-token-support pass→na (2 base); image-alt-prose na→pass (1 base); mcp-transport-streamable pass→warn (3 base); response-latency-p95 warn→pass (1 base) |

## Effect of the release decisions on this leaderboard

- **Decision 1, protocol-only MCP probing (no `tools/call`):** 37 companies had a verdict on `mcp-error-reporting` or `mcp-honest-schemas` under 3.3.1; both checks are `skip` on 3.4.0, so they no longer count for or against them: exa.ai (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ -2); augmentcode.com (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ -1); glean.com (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ -1); huggingface.co (mcp-error-reporting pass→skip, mcp-honest-schemas pass→skip; Δ -1); typesafe.ai (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ -1); anthropic.com (mcp-error-reporting pass→skip, mcp-honest-schemas pass→skip; Δ 0); baseten.co (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ 0); cerebrium.ai (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ 0); cohere.com (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ 0); e2b.dev (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ 0); glintbase.dev (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ 0); gusto.com (mcp-error-reporting pass→skip, mcp-honest-schemas pass→skip; Δ 0); kaggle.com (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ 0); lovable.dev (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ 0); microsoft.com (mcp-error-reporting pass→skip, mcp-honest-schemas pass→skip; Δ 0); ollama.com (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ 0); perplexity.ai (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ 0); pxxl.app (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ 0); thumbgate.ai (mcp-error-reporting pass→skip, mcp-honest-schemas pass→skip; Δ 0); wandb.ai (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ 0); x.ai (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ 0); cresta.com (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ +1); langchain.com (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ +1); ora.ai (mcp-error-reporting pass→skip, mcp-honest-schemas pass→skip; Δ +1); runlayer.com (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ +1); tastelabs.com (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ +1); together.ai (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ +1); windsurf.com (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ +6); electricwheelchairshop.com (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ +26); ohelenlashes.com (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ +27); arcade.dev (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ +28); replit.com (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ +28); anywellshop.com (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ +29); sarvam.ai (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ +29); coreweave.com (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ +30); comfy.org (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ +32); openrouter.ai (mcp-error-reporting pass→skip, mcp-honest-schemas skip→skip; Δ +37).
- **Decision 2, ARD served as plain JSON counts (with a warning):** `ard-catalog` passes on 15 companies (exa.ai, huggingface.co, mailtrap.io, supabase.com, telnyx.com, cloudflare.com, github.com, glintbase.dev, unkey.com, vercel.com, zernio.com, composio.dev, ora.ai, arcade.dev, openrouter.ai); requiring `application/ard+json` would have put at risk only those among them passing through a JSON-served `ard.json` alone (per-site media types are in the scan evidence, not in this file).
- **Decision 3, user agent `GlintbaseScanner/3.6`:** the 3.4.0 run sent the 3.6 string and the 3.3.1 run the 3.5 string; any edge treating them differently would show up as a gate or homepage change in `scores.csv`.
- **Decision 4, the notProbed audit as decided:** removed checks were never measured, so they move no score; base coverage rises accordingly.
- **S8, signed requests:** on in 3.4.0, but this trial ran from a machine without the signing key, so its requests were unsigned. E6 found that signing changed no edge decision.

## New and changed checks on `ars-3.4.0`

- `content-signal-consistency`: na 82, pass 25, skip 6, warn 1
- `mcp-skills-extension`: na 80, skip 31, pass 3
- `ard-catalog`: warn 99, pass 15
- `ard-entries-valid`: na 107, pass 6, warn 1
- `markdown-alternate-link`: na 84, pass 23, skip 7
- `webmcp`: na 106, pass 8
- `markdown-table-syntax`: na 109, pass 5
- `image-alt-prose`: pass 76, na 21, warn 10, skip 7
- `mcp-app-registry`: na 46, warn 36, skip 31, pass 1
- `mcp-apps-ui-quality`: na 82, skip 31, pass 1
- `mcp-view-csp`: na 82, skip 31, warn 1
- `api-bulk-batch-operations`: na 88, warn 16, pass 10
- `api-sandbox-environment`: na 88, warn 26
- `api-graphql-schema`: na 111, pass 3
- `mpp-support`: skip 111, na 3
- `ucp-support`: skip 111, pass 3
- `ap2-support`: skip 111, na 3
- `anti-crawler-challenge-free`: pass 107, fail 6, skip 1

## Files

- `scores.csv`: one row per company: stored score, `ars-3.3.1` and `ars-3.4.0` scores and grades, delta, base coverage, cause, and the score-moving check changes.

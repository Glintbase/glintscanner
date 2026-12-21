# ARS 3.4 trial rescan, 2026-12-19: `ars-3.3.1` vs `ars-3.4.0`

**Run:** 2026-12-19, from one machine, both versions back to back, read-only. The 37 companies with an MCP server were scanned again on 2026-12-20, both versions back to back, after decision 1 was corrected to *never call a real tool* (`canary-only`); their rows replace the 2026-12-19 rows (`scripts/rescan-leaderboard.ts` without `--apply`; nothing was saved).
**Baseline:** `ars-3.3.1` from `origin/main` (`--force`). **New:** `ars-3.4.0` from `feat/ars-3.4` with the release decisions of 2026-12-17 as corrected on 2026-12-20: MCP probing never calls a real tool (only the unknown-tool canary), ARD plain JSON counted with a warning, user agent `GlintbaseScanner/3.6`, the notProbed audit as decided, signing on (no key on the trial machine, so unsigned).
**Scope:** 117 leaderboard companies today; 114 scored on both versions; 3 failed on at least one (listed in `scores.csv`).

Per the methodology, 3.4 scores are never published side by side with 3.3 scores. This file exists to review the release before `--apply`. The previous trial (2026-11-14) is in [`../ars-3.4-dry-run/`](../ars-3.4-dry-run/).

## Summary

| | `ars-3.3.1` | `ars-3.4.0` |
|---|---:|---:|
| Mean score | 51.8 | 54.8 |
| Median score | 47 | 59 |
| Mean base coverage | 56% | 70% |
| Companies capped by a gate | 34 | 19 |
| Grades | A+ 0, A 1, B 33, C 18, D 48, F 14 | A+ 0, A 1, B 43, C 19, D 40, F 11 |

- **Median change:** 0 points; **mean change:** +3.1.
- **Direction:** 38 up, 62 unchanged, 14 down.
- **Change distribution:** -9: 1, -7: 1, -6: 1, -4: 1, -1: 10, 0: 62, +1: 18, +2: 2, +4: 2, +7: 1, +9: 1, +10: 1, +12: 1, +14: 2, +17: 1, +26: 1, +27: 1, +29: 3, +30: 1, +32: 1, +34: 1, +37: 1.
- **Grade moves:** D → B (9), F → D (3), C → B (2), D → C (2), B → C (1); 97 companies keep their grade.
- **False bot-challenge gate lifted** (fail on 3.3.1, pass on 3.4.0): 15 companies: openai.com (+4), skild.ai (+9), hippocraticai.com (+10), emergent.sh (+12), writer.com (+14), dodopayments.com (+17), electricwheelchairshop.com (+26), ohelenlashes.com (+27), anywellshop.com (+29), arcade.dev (+29), sarvam.ai (+29), coreweave.com (+30), comfy.org (+32), replit.com (+34), openrouter.ai (+37).
- **Everyone else** (99 companies): -9 to +14, mean +0.11.
- **Archetype changes:** electricwheelchairshop.com (devtool → ecommerce), ohelenlashes.com (devtool → ecommerce), anywellshop.com (devtool → ecommerce).
- **Cause of each move** (`cause` column): rubric 14, mixed 36, noise 2, none 0, among 52 companies that moved. *rubric*: only checks whose rules changed in 3.4 moved (or the gate fix / archetype). *noise*: only checks with unchanged rules moved (latency, a page that timed out once, a robots.txt fetch). *mixed*: both.

## Reading the results

- **Most of the movement is the correction to the bot-challenge gate.** ARS 3.3 capped 15 of these companies at 47, or skipped their homepage checks, although they served their pages: the "challenge" marker was inside a script (Cloudflare's passive bot-detection script on 12, Shopify's form script on the 3 Shopify stores). Each was re-fetched to confirm status 200, no `cf-mitigated` header, 1,900 to 16,000 characters of prose, and the marker only inside `<script>` (12 on 2026-11-14, writer.com, arcade.dev and openai.com on 2026-12-19). These 15 account for the +9 to +37 moves and the 9 D → B grade moves; the other 99 companies move by −9 to +14, mean +0.11.
- **The rubric otherwise moves little.** `image-alt-prose` (1-point base check, now probed) explains most ±1 moves.
- **The three largest drops are checks whose rules did not change**:
  - **stripe.com (−7):** `robots-ai-policy-quality` read differently in the two runs. Rescanned on 2026-12-21: 71 on 3.3.1 and 72 on 3.4.0, robots.txt passing on both.
  - **decagon.ai (−6):** `developer-portal`, whose `/docs` and `/developers` requests have a 2-second timeout.
  - **runwayml.com (−9):** its MCP endpoint answered with an auth challenge in the 3.3.1 run and not in the 3.4.0 run (`mcp-transport-streamable`, the bearer and auth checks). The site did not respond to either version on 2026-12-21, so this is **unresolved**: rescan it before `--apply`.
- **Storefronts:** electricwheelchairshop.com, ohelenlashes.com and anywellshop.com are now classified e-commerce. All three pass `ucp-support`; Shopify serves a real UCP profile, and the random control path answers 404.
- **Decision 1** keeps `mcp-error-reporting` (it passes on 37 companies); only `mcp-honest-schemas` is lost (see below).
- **Coverage** rises from 56% to 70%, because removed checks no longer count as unmeasurable and lifted gates make homepage checks measurable again. Coverage is not compared across versions.

## Compared with the 2026-11-14 trial

- **Leaderboard:** 106 companies scored on both versions on Nov 14, 114 today; 105 in both trials. New since Nov 14: supabase.com, kaggle.com, thumbgate.ai, tinybird.co, composio.dev, runlayer.com, svix.com, iiservz.com, arcade.dev. No longer scored: meritsdata.com.
- **Nov 14:** median 47 → 55, mean 49.9 → 52.4. **Today:** median 47 → 59, mean 51.8 → 54.8.
- **Change differs by 3+ points from Nov 14:** runwayml.com (Nov 14 +1, now -9), stripe.com (Nov 14 0, now -7), decagon.ai (Nov 14 0, now -6), ollama.com (Nov 14 -3, now 0), arrivl.ai (Nov 14 -2, now +1), bolt.new (Nov 14 0, now +4), openai.com (Nov 14 0, now +4), nvidia.com (Nov 14 +2, now +14), writer.com (Nov 14 0, now +14), sarvam.ai (Nov 14 +23, now +29), replit.com (Nov 14 +27, now +34).
- **3.4.0 grade differs from Nov 14:** stripe.com (B → C), ai.meta.com (F → D), mailtrap.io (C → B), cohere.com (C → B), modal.com (D → B), v0.app (C → F), tastelabs.com (D → B), bolt.new (D → C), openai.com (F → D), writer.com (F → D).

## Biggest movers and why

| Company | 3.3.1 | 3.4.0 | Δ | Cause | Score-moving changes |
|---|---:|---:|---:|---|---|
| openrouter.ai | 47 D | 84 B | +37 | mixed | gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); page-token-budget skip→pass (1 base); code-fence-validity skip→pass (1 base) |
| replit.com | 47 D | 81 B | +34 | mixed | gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); page-token-budget skip→pass (1 base); code-fence-validity skip→pass (1 base) |
| comfy.org | 47 D | 79 B | +32 | mixed | gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); page-token-budget skip→pass (1 base); code-fence-validity skip→pass (1 base) |
| coreweave.com | 47 D | 77 B | +30 | mixed | gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); page-token-budget skip→pass (1 base); code-fence-validity skip→pass (1 base) |
| anywellshop.com | 47 D | 76 B | +29 | mixed | archetype devtool→ecommerce (layer weights); gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); page-token-budget skip→pass (1 base) |
| arcade.dev | 47 D | 76 B | +29 | mixed | gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); page-token-budget skip→pass (1 base); code-fence-validity skip→pass (1 base) |
| sarvam.ai | 47 D | 76 B | +29 | mixed | gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); page-token-budget skip→pass (1 base); code-fence-validity skip→pass (1 base) |
| ohelenlashes.com | 47 D | 74 B | +27 | mixed | archetype devtool→ecommerce (layer weights); gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); page-token-budget skip→pass (1 base) |
| electricwheelchairshop.com | 47 D | 73 B | +26 | mixed | archetype devtool→ecommerce (layer weights); gates: [anti-crawler-challenge-free] → [none]; page-token-budget skip→pass (1 base); code-fence-validity skip→pass (1 base) |
| dodopayments.com | 47 D | 64 C | +17 | mixed | gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); page-token-budget skip→pass (1 base); code-fence-validity skip→pass (1 base) |
| nvidia.com | 27 F | 41 D | +14 | mixed | content-no-js skip→pass (3 base); anti-crawler-challenge-free skip→pass (2 base); page-token-budget skip→pass (1 base); code-fence-validity skip→pass (1 base) |
| writer.com | 28 D | 42 D | +14 | mixed | gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); page-token-budget skip→pass (1 base); code-fence-validity skip→pass (1 base) |
| emergent.sh | 47 D | 59 C | +12 | mixed | gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); page-token-budget skip→pass (1 base); code-fence-validity skip→pass (1 base) |
| hippocraticai.com | 20 F | 30 D | +10 | mixed | gates: [anti-crawler-challenge-free] → [none]; page-token-budget skip→pass (1 base); code-fence-validity skip→pass (1 base); compression-gzip-br skip→pass (1 base) |
| runwayml.com | 67 C | 58 C | -9 | mixed | auth-bearer-token-support pass→na (2 base); image-alt-prose na→pass (1 base); mcp-transport-streamable pass→warn (3 base); response-latency-p95 warn→pass (1 base) |

## Effect of the release decisions on this leaderboard

- **Decision 1, never call a real tool (`canary-only`):** the scanner still sends one `tools/call` to a tool name that cannot exist, so `mcp-error-reporting` is measured as before (37 of the 37 companies with an MCP verdict under 3.3.1 have one on 3.4.0). It no longer calls a zero-argument read-only tool, so `mcp-honest-schemas` (2, bonus) is `skip` on every scan; it had a verdict on 6 companies under 3.3.1: huggingface.co (pass), gusto.com (pass), microsoft.com (pass), ora.ai (pass), anthropic.com (pass), thumbgate.ai (pass). As a bonus check, its loss can only lower a score that it had raised.
- **Decision 2, ARD served as plain JSON counts (with a warning):** `ard-catalog` passes on 15 companies (mailtrap.io, supabase.com, telnyx.com, cloudflare.com, exa.ai, github.com, glintbase.dev, huggingface.co, ora.ai, unkey.com, vercel.com, zernio.com, composio.dev, arcade.dev, openrouter.ai); requiring `application/ard+json` would have put at risk only those among them passing through a JSON-served `ard.json` alone (per-site media types are in the scan evidence, not in this file).
- **Decision 3, user agent `GlintbaseScanner/3.6`:** the 3.4.0 run sent the 3.6 string and the 3.3.1 run the 3.5 string; any edge treating them differently would show up as a gate or homepage change in `scores.csv`.
- **Decision 4, the notProbed audit as decided:** removed checks were never measured, so they move no score; base coverage rises accordingly.
- **S8, signed requests:** on in 3.4.0, but this trial ran from a machine without the signing key, so its requests were unsigned. E6 found that signing changed no edge decision.

## New and changed checks on `ars-3.4.0`

- `content-signal-consistency`: na 82, pass 25, skip 6, warn 1
- `mcp-skills-extension`: na 81, skip 31, pass 2
- `ard-catalog`: warn 99, pass 15
- `ard-entries-valid`: na 107, pass 6, warn 1
- `markdown-alternate-link`: na 84, pass 23, skip 7
- `webmcp`: na 107, pass 7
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

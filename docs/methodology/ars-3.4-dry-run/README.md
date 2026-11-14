# ARS 3.4 dry-run rescan: `ars-3.3.1` vs `ars-3.4.0`

**Run:** 2026-11-14, from one machine (local network), both versions back to back, read-only (`scripts/rescan-leaderboard.ts` without `--apply`; nothing was saved).
**Baseline:** `ars-3.3.1` from `main` (`--force`). **New:** `ars-3.4.0` from `feat/ars-3.4`. Same machine, same day, so the comparison is not confounded by network vantage; the stored leaderboard scores were measured from the hosted scanner and are listed only for reference.
**Scope:** 108 leaderboard companies; 106 scored on both versions; 2 failed on at least one (listed in `scores.csv`).

Per the methodology, 3.4 scores are never published side by side with 3.3 scores. This file exists to review the release before `--apply`.

## Summary

| | `ars-3.3.1` | `ars-3.4.0` |
|---|---:|---:|
| Mean score | 49.9 | 52.4 |
| Median score | 47 | 55 |
| Mean base coverage | 55% | 69% |
| Grades | A+ 0, A 1, B 26, C 18, D 47, F 14 | A+ 0, A 1, B 35, C 19, D 38, F 13 |

- **Median change:** +0 points (mean +2.5).
- **Direction:** 26 up, 68 unchanged, 12 down.
- **Change distribution:** -4: 1, -3: 2, -2: 2, -1: 7, 0: 68, +1: 13, +2: 1, +9: 1, +10: 2, +17: 1, +23: 1, +25: 1, +27: 2, +29: 2, +32: 1, +37: 1.
- **Grade moves:** D → B (8), F → D (2), D → C (2), D → F (1), C → B (1); 92 companies keep their grade.

**Cause of each move** (`cause` column in `scores.csv`): rubric 10, mixed 24, noise 4, none 0, among the 38 companies that moved. *rubric*: only checks whose rules changed in 3.4 moved. *noise*: only checks with unchanged rules moved (latency, a page that timed out once, a robots.txt fetch), i.e. run-to-run variation between two scans a few hours apart. *mixed*: both. *none*: no check with points changed (a rounding effect of bonus or coverage).

- **Archetype changes:** ohelenlashes.com (devtool → ecommerce), electricwheelchairshop.com (devtool → ecommerce), anywellshop.com (devtool → ecommerce).
- **Anti-crawler gate lifted (pass in 3.4, fail in 3.3):** ohelenlashes.com, electricwheelchairshop.com, anywellshop.com, comfy.org, coreweave.com, emergent.sh, dodopayments.com, openrouter.ai, sarvam.ai, skild.ai, hippocraticai.com, replit.com.

Some of the change on any one site is measurement noise (latency, a request that times out once); a ±1 move with no score-moving check change in `scores.csv` is noise, not rubric.

## Reading the results

- **Almost all of the movement comes from one fix: false bot-challenge gates.** In 3.3, 12 companies failed `anti-crawler-challenge-free` and were capped at 47 (and their homepage checks skipped as "not observed") although they served HTTP 200 with 1,900–16,000 characters of prose. The "challenge" was a string inside a script: Cloudflare's passive bot-detection script (`/cdn-cgi/challenge-platform`), which Cloudflare injects into ordinary pages, on 9 of them (comfy.org, coreweave.com, emergent.sh, dodopayments.com, openrouter.ai, sarvam.ai, skild.ai, hippocraticai.com, replit.com), and `'g-recaptcha-response'` in Shopify's form script on the 3 Shopify stores. Each was re-fetched on 2026-11-14 to confirm: status 200, no `cf-mitigated` header, markers only inside `<script>`. Gated companies drop from 33 to 21. Those 12 account for the +9 to +37 moves, the 8 D → B grade moves and the median rising from 47 to 55. The other 94 companies move by −4 to +2, mean −0.06.
- **This is a correction to 3.3, not a reward.** These sites were readable by plain-fetch agents all along; 3.3 mis-measured them. Any published figure that counted leaderboard sites "walled" by the scanner's gate should be checked against this list. The Silent Wall study used its own harness and is not affected by this scanner check.
- **Archetype:** the 3 Shopify storefronts (ohelenlashes.com, electricwheelchairshop.com, anywellshop.com) are now classified e-commerce (they were devtool by default), so the payments layer applies. All three pass `ucp-support`: Shopify serves a genuine UCP profile at `/.well-known/ucp`, and the random control path answers 404. No other company changed archetype (a docs-URL company that briefly flipped in testing was fixed before this run: the homepage only fills in when the URL gives no signal).
- **The rubric otherwise moves little:** `image-alt-prose` (1-point base check) explains most ±1 moves. Of the 12 small drops (−1 to −4), 4 include an `image-alt-prose` warn (imbue.com, cerebrium.ai, elevenlabs.io, typesafe.ai); the rest come from checks whose rules did not change and that varied between runs: latency, `developer-portal` (aws.amazon.com), `content-no-js` (ollama.com), the MCP probe (telnyx.com), `llms-txt-links-resolve` (arrivl.ai). See the `cause` column. The one D → F move, ai.meta.com 28 → 27, is a latency check.
- **Coverage** rises from 55% to 69%: removed checks no longer count as unmeasurable, and lifted gates make homepage checks measurable again.
- **S5:** 7 companies' `/.well-known/api-catalog` is a catch-all page (vaulted-app-six.vercel.app, windsurf.com, wandb.ai, pxxl.app, moonshot.ai, rewind-stores.com, prembly.com): warn → na on a bonus check, no score effect. No company lost a pass to S5.
- **S6:** `webmcp` passes on the same 7 companies in both versions in this run. An earlier run showed 2 storefronts flipping, which turned out to be run-to-run variation: the WebMCP check fetches the homepage again with a 3 s timeout. The edge-injected bridge was verified on Commerce.com demo stores (see the methodology), not on a leaderboard company.
- **S3:** glean.com and huggingface.co declare `io.modelcontextprotocol/skills` with a working `skills/list`. **S1:** 1 Content-Signal conflict (replicate.com). **S2:** `ard-catalog` passes on the same 9 companies; `ard-entries-valid` goes pass → warn only on glintbase.dev, whose pre-draft `ard.json` is fixed on the glintbase.dev branch `fix/ard-draft-00` (not merged).

## Biggest movers and why

"Why" lists the checks with points whose status changed between the two runs, most important first (a pass gained or lost, then base checks entering or leaving the verifiable set). Removing never-measured base checks changes no layer's verifiable base, so removals alone don't move scores.

| Company | 3.3.1 | 3.4.0 | Δ | Cause | Score-moving changes |
|---|---:|---:|---:|---|---|
| openrouter.ai | 47 D | 84 B | +37 | mixed | gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); llms-txt-links-resolve na→pass (2 base); page-token-budget skip→pass (1 base) |
| comfy.org | 47 D | 79 B | +32 | mixed | gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); page-token-budget skip→pass (1 base); code-fence-validity skip→pass (1 base) |
| anywellshop.com | 47 D | 76 B | +29 | mixed | archetype devtool→ecommerce (layer weights); gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); page-token-budget skip→pass (1 base) |
| coreweave.com | 47 D | 76 B | +29 | mixed | gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); page-token-budget skip→pass (1 base); code-fence-validity skip→pass (1 base) |
| ohelenlashes.com | 47 D | 74 B | +27 | mixed | archetype devtool→ecommerce (layer weights); gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); page-token-budget skip→pass (1 base) |
| replit.com | 47 D | 74 B | +27 | mixed | gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); page-token-budget skip→pass (1 base); code-fence-validity skip→pass (1 base) |
| electricwheelchairshop.com | 47 D | 72 B | +25 | mixed | archetype devtool→ecommerce (layer weights); gates: [anti-crawler-challenge-free] → [none]; page-token-budget skip→pass (1 base); code-fence-validity skip→pass (1 base) |
| sarvam.ai | 47 D | 70 B | +23 | mixed | gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); page-token-budget skip→pass (1 base); code-fence-validity skip→pass (1 base) |
| dodopayments.com | 47 D | 64 C | +17 | mixed | gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); page-token-budget skip→pass (1 base); code-fence-validity skip→pass (1 base) |
| emergent.sh | 47 D | 57 C | +10 | mixed | gates: [anti-crawler-challenge-free] → [none]; content-no-js skip→pass (3 base); page-token-budget skip→pass (1 base); code-fence-validity skip→pass (1 base) |
| hippocraticai.com | 20 F | 30 D | +10 | mixed | gates: [anti-crawler-challenge-free] → [none]; page-token-budget skip→pass (1 base); code-fence-validity skip→pass (1 base); compression-gzip-br skip→pass (1 base) |
| skild.ai | 8 F | 17 F | +9 | mixed | gates: [anti-crawler-challenge-free] → [none]; page-token-budget skip→pass (1 base); code-fence-validity skip→pass (1 base); cors-headers skip→pass (1 base) |

## Check-level changes across paired companies

Status transitions seen on at least 2 companies (removed checks omitted):

- 79 × `mcp-skills-extension`: (new) → na
- 76 × `content-signal-consistency`: (new) → na
- 64 × `image-alt-prose`: na → pass
- 36 × `mcp-app-registry`: na → warn
- 25 × `mcp-app-registry`: na → skip
- 25 × `mcp-apps-ui-quality`: na → skip
- 25 × `mcp-view-csp`: na → skip
- 25 × `mcp-skills-extension`: (new) → skip
- 22 × `api-sandbox-environment`: na → warn
- 20 × `content-signal-consistency`: (new) → pass
- 14 × `api-bulk-batch-operations`: na → warn
- 12 × `page-token-budget`: skip → pass
- 12 × `crosspage-policy-consistency`: skip → pass
- 12 × `code-fence-validity`: skip → pass
- 12 × `compression-gzip-br`: skip → pass
- 12 × `meta-description-quality`: skip → pass
- 12 × `charset-utf8-declared`: skip → pass
- 12 × `status-code-accuracy`: skip → pass
- 12 × `anti-crawler-challenge-free`: fail → pass
- 11 × `image-alt-prose`: na → warn
- 11 × `content-type-charset`: skip → pass
- 11 × `canonical-url-present`: skip → pass
- 11 × `robots-edge-consistency`: warn → pass
- 10 × `image-alt-prose`: na → skip
- 10 × `cache-control-headers`: skip → pass
- 10 × `text-density-ratio`: skip → warn
- 10 × `cors-headers`: skip → warn
- 10 × `json-ld-structured-data`: skip → pass
- 9 × `content-signal-consistency`: (new) → skip
- 9 × `etag-caching`: skip → warn
- 9 × `response-latency-p95`: skip → pass
- 9 × `content-no-js`: skip → pass
- 9 × `llms-txt-graph-reachability`: skip → warn
- 9 × `clean-semantic-html`: skip → pass
- 9 × `heading-hierarchy`: skip → pass
- 9 × `security-headers-csp`: skip → pass
- 8 × `api-bulk-batch-operations`: na → pass
- 8 × `markdown-alternate-link`: skip → na
- 8 × `link-header-canonical`: skip → pass
- 7 × `response-latency-p95`: pass → warn
- 7 × `response-latency-p95`: warn → pass
- 7 × `api-catalog-rfc9727`: warn → na
- 7 × `nojs-fact-integrity`: skip → pass
- 5 × `nojs-fact-integrity`: skip → warn
- 4 × `link-header-canonical`: skip → na
- 3 × `markdown-alternate-link`: na → pass
- 3 × `content-no-js`: skip → warn
- 3 × `clean-semantic-html`: skip → warn
- 3 × `heading-hierarchy`: skip → warn
- 3 × `security-headers-csp`: skip → warn
- 3 × `markdown-alternate-link`: skip → pass
- 3 × `etag-caching`: skip → pass
- 3 × `response-latency-p95`: skip → warn
- 3 × `api-graphql-schema`: na → pass
- 3 × `acp-support`: skip → na
- 3 × `acp-delegate-payment`: skip → na
- 3 × `ucp-support`: skip → pass
- 3 × `ap2-support`: skip → na
- 3 × `x402-support`: skip → na
- 3 × `mpp-support`: skip → na
- 2 × `llms-txt-links-resolve`: pass → warn
- 2 × `compression-gzip-br`: pass → warn
- 2 × `mcp-skills-extension`: (new) → pass
- 2 × `llms-txt-exists`: na → pass
- 2 × `llms-txt-formatting`: na → pass
- 2 × `llms-txt-links-resolve`: na → pass
- 2 × `llms-txt-graph-reachability`: na → pass
- 2 × `markdown-table-syntax`: na → pass
- 2 × `cors-headers`: skip → pass
- 2 × `json-ld-structured-data`: skip → warn
- 2 × `cache-control-headers`: skip → warn
- 2 × `text-density-ratio`: skip → pass

## New and changed checks on `ars-3.4.0`

- `content-signal-consistency`: na 76, pass 20, skip 9, warn 1
- `mcp-skills-extension`: na 79, skip 25, pass 2
- `ard-catalog`: warn 97, pass 9
- `ard-entries-valid`: na 102, pass 3, warn 1
- `markdown-alternate-link`: na 81, pass 14, skip 10, warn 1
- `webmcp`: na 99, pass 7
- `markdown-table-syntax`: na 104, pass 2
- `image-alt-prose`: pass 64, na 21, warn 11, skip 10
- `mcp-app-registry`: na 45, warn 36, skip 25
- `mcp-apps-ui-quality`: na 81, skip 25
- `mcp-view-csp`: na 81, skip 25
- `api-bulk-batch-operations`: na 84, warn 14, pass 8
- `api-sandbox-environment`: na 84, warn 22
- `api-graphql-schema`: na 103, pass 3
- `mpp-support`: skip 103, na 3
- `ucp-support`: skip 103, pass 3
- `ap2-support`: skip 103, na 3

## Files

- `scores.csv`: one row per company: stored score, local `ars-3.3.1` and `ars-3.4.0` scores and grades, delta, base coverage, and the score-moving check changes.

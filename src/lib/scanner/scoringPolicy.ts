/**
 * ARS 3.4 release decisions (GLINTBASE_PUBLISH_PLAN_DEC2026.md §2), recorded as code constants, not
 * environment variables, so a score version always means one rule set. Changing one is a scoring
 * change: it needs a version bump and a rescan. Each comment names the ARS 3.3 behaviour it replaces.
 */

/**
 * Decision 1: which MCP requests the scanner may send to a third party's server.
 * - `readonly-tools` (ARS 3.2-3.3 behaviour): protocol requests (handshake, `tools/list`,
 *   `skills/list`, one `resources/read`) plus two `tools/call`s: a zero-argument tool the server
 *   annotates `readOnlyHint: true` (`mcp-honest-schemas`) and an unknown-tool canary
 *   (`mcp-error-reporting`).
 * - `canary-only` (chosen for 3.4): protocol requests plus the unknown-tool canary (a tool name that
 *   cannot exist, empty arguments), so in-channel error reporting is still measured; never a real tool.
 *   `mcp-honest-schemas` (2, bonus), which needs a real tool call, is `skip`: not observed. This is
 *   the rule Glintbase's MCP reliability studies follow.
 * - `protocol-only`: never `tools/call` at all; `mcp-error-reporting` (2, base) is also `skip`.
 */
export type McpToolCallPolicy = 'readonly-tools' | 'canary-only' | 'protocol-only';

export interface ScoringPolicy {
  mcpToolCalls: McpToolCallPolicy;
  /**
   * Decision 2: an ARD manifest served with a media type other than `application/ard+json`.
   * `false` (chosen for 3.4): it counts for `ard-catalog`, and the media type is reported as a warning.
   * `true`: it does not count (the AI Catalog fallback still can).
   */
  ardRequireMediaType: boolean;
  /**
   * Decision 3: the version token in the scanner's user agent,
   * `Mozilla/5.0 (compatible; GlintbaseScanner/<v>; +https://glintbase.dev/research/bot)`.
   * 3.4: '3.6' (ARS 3.3 sent 3.5), with the bot page updated in the same release.
   */
  scannerUaVersion: string;
  /**
   * Decision 4: ids of checks removed in ARS 3.4 (probes/removedChecks.ts) to keep instead, as
   * reported never-measured checks the way ARS 3.3 carried them. 3.4: none.
   */
  restoreRemovedChecks: readonly string[];
  /**
   * S8: sign scanner requests with Web Bot Auth (HTTP Message Signatures, RFC 9421, Ed25519).
   * Needs SCANNER_SIGNING_KEY (see v2/webBotAuth.ts) and the key directory served on
   * scan.glintbase.dev; without the key nothing is signed. Signing has no score effect. 3.4: on.
   */
  signRequests: boolean;
}

/** The ARS 3.4 decisions (2026-12-17). */
export const SCORING_POLICY: ScoringPolicy = {
  mcpToolCalls: 'canary-only',
  ardRequireMediaType: false,
  scannerUaVersion: '3.6',
  restoreRemovedChecks: [],
  signRequests: true,
};

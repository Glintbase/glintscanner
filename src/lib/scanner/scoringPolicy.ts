/**
 * ARS 3.4 release switches: the decisions still open before release
 * (GLINTBASE_PUBLISH_PLAN_DEC2026.md §2). Each is a code constant, not an environment variable, so a
 * score version always means one rule set: flip a value here, run the tests, and ship it with the
 * version. Defaults keep the behaviour ARS 3.3 had; the recommendation is noted on each.
 */

/**
 * Decision 1: which MCP requests the scanner may send to a third party's server.
 * - `readonly-tools` (ARS 3.2-3.3 behaviour): protocol requests (handshake, `tools/list`,
 *   `skills/list`, one `resources/read`) plus two `tools/call`s: a zero-argument tool the server
 *   annotates `readOnlyHint: true` (`mcp-honest-schemas`) and an unknown-tool canary
 *   (`mcp-error-reporting`).
 * - `protocol-only` (recommended): the same protocol requests, never `tools/call`. Then
 *   `mcp-error-reporting` (2, base) and `mcp-honest-schemas` (2, bonus) are `skip`: not observed.
 */
export type McpToolCallPolicy = 'readonly-tools' | 'protocol-only';

export interface ScoringPolicy {
  mcpToolCalls: McpToolCallPolicy;
  /**
   * Decision 2: an ARD manifest served with a media type other than `application/ard+json`.
   * `false` (recommended): it counts for `ard-catalog`, and the media type is reported as a warning.
   * `true`: it does not count (the AI Catalog fallback still can).
   */
  ardRequireMediaType: boolean;
  /**
   * Decision 3: the version token in the scanner's user agent,
   * `Mozilla/5.0 (compatible; GlintbaseScanner/<v>; +https://glintbase.dev/research/bot)`.
   * Recommended: '3.6', with the bot page updated in the same release.
   */
  scannerUaVersion: string;
  /**
   * Decision 4: ids of checks removed in ARS 3.4 (probes/removedChecks.ts) to keep instead, as
   * reported never-measured checks the way ARS 3.3 carried them. Recommended: none.
   */
  restoreRemovedChecks: readonly string[];
  /**
   * S8: sign scanner requests with Web Bot Auth (HTTP Message Signatures, RFC 9421, Ed25519).
   * Needs SCANNER_SIGNING_KEY (see v2/webBotAuth.ts) and the key directory served on
   * scan.glintbase.dev. Signing has no score effect. Off until signed off.
   */
  signRequests: boolean;
}

export const SCORING_POLICY: ScoringPolicy = {
  mcpToolCalls: 'readonly-tools',
  ardRequireMediaType: false,
  scannerUaVersion: '3.5',
  restoreRemovedChecks: [],
  signRequests: false,
};

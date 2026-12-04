/**
 * The non-secret facts of an OAuth grant, for logs and operator notices:
 * which grant, which team, which client, which person. Never the key.
 */
export type GrantFacts = {
  readonly gid: string;
  readonly team?: string;
  readonly cid?: string;
  readonly sub?: string;
  /**
   * The names behind the ids, when the authorization server sealed them
   * into the token (`ed`). Absent on older tokens and when it could not
   * resolve them.
   */
  readonly personName?: string;
  readonly personEmail?: string;
  readonly teamName?: string;
  readonly clientName?: string;
};

/**
 * What an authenticated request carries into the tool layer: the Calypso API
 * key every tool call is made with, and a non-secret label for logs.
 */
export type Credential = {
  readonly apiKey: string;
  /** Safe to log: `grant:<gid>` or `key:sk-…abcd`. Never the key itself. */
  readonly principal: string;
  /** OAuth scopes granted, empty for raw API keys (which carry all). */
  readonly scopes: readonly string[];
  /** Present for an OAuth grant; a raw API key has none. */
  readonly grant?: GrantFacts;
  /**
   * The access token itself, for a product whose tools call another of our
   * own servers on the person's behalf (the authorization server verifies it
   * again there). Present for an OAuth grant only. Never logged.
   */
  readonly accessToken?: string;
};

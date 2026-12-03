/**
 * The Elephant console: where a person does what a chat must not.
 *
 * Upgrading a plan happens there, so the link this server hands a user when
 * a plan's limit is reached starts from here.
 */
export const ELEPHANT_CONSOLE_URL = "https://elephant.calypso.so";

/** Where a person sees their plan and upgrades it. */
export function billingUrl(): string {
  return `${ELEPHANT_CONSOLE_URL}/project/billing`;
}

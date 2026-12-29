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

/**
 * The address a person is sent to for their plan: the one the API stated,
 * only when it is an `https` address on the console's own host; otherwise the
 * console's billing page. No value from the API can put another address in
 * front of a user.
 */
export function ownBillingLink(stated: string | undefined): string {
  if (!stated) return billingUrl();
  try {
    const url = new URL(stated);
    const own = new URL(ELEPHANT_CONSOLE_URL);
    return url.protocol === "https:" && url.host === own.host
      ? stated
      : billingUrl();
  } catch {
    return billingUrl();
  }
}

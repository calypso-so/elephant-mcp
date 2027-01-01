/**
 * The Elephant console: where a person does what a chat must not.
 *
 * Upgrading a plan happens there, so the link this server hands a user when
 * a plan's limit is reached starts from here.
 */
export const ELEPHANT_CONSOLE_URL = "https://elephant.calypso.so";

/**
 * A billing page of the console, asked to open on its plan chooser
 * (`manage=plans`). The page opens the chooser for a person who may change
 * the plan, and chooses nothing by itself.
 */
function onThePlanChooser(page: string): string {
  const url = new URL(page);
  url.searchParams.set("manage", "plans");
  return url.toString();
}

/** Where a person sees their plan and upgrades it, opened on the plans. */
export function billingUrl(): string {
  return onThePlanChooser(`${ELEPHANT_CONSOLE_URL}/project/billing`);
}

/**
 * The address a person is sent to for their plan: the one the API stated,
 * only when it is an `https` address on the console's own host; otherwise the
 * console's billing page. Either way it opens on the plan chooser. No value
 * from the API can put another address in front of a user.
 */
export function ownBillingLink(stated: string | undefined): string {
  if (!stated) return billingUrl();
  try {
    const url = new URL(stated);
    const own = new URL(ELEPHANT_CONSOLE_URL);
    return url.protocol === "https:" && url.host === own.host
      ? onThePlanChooser(stated)
      : billingUrl();
  } catch {
    return billingUrl();
  }
}

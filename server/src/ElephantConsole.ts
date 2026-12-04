/**
 * The Elephant console: where a person does what a chat must not.
 *
 * Upgrading a plan, adding sources by hand, deleting, and connecting a
 * storage service all happen there, so every link this server hands a user
 * starts from here.
 */
export const ELEPHANT_CONSOLE_URL = "https://elephant.calypso.so";

/** Where a person sees their plan and upgrades it. */
export function billingUrl(): string {
  return `${ELEPHANT_CONSOLE_URL}/project/billing`;
}

/** Where a person adds sources and sees their buckets. */
export const BUCKETS_URL = `${ELEPHANT_CONSOLE_URL}/buckets`;

/**
 * Where a person connects a storage service. With a service id the page
 * opens on that service; the sign-in still starts only when they press it.
 */
export function connectionsUrl(serviceId?: string): string {
  const base = `${ELEPHANT_CONSOLE_URL}/connections`;
  return serviceId ? `${base}?connect=${encodeURIComponent(serviceId)}` : base;
}

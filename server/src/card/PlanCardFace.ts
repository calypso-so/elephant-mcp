import {
  LOW_FROM,
  type OfferedPlan,
  type PlanCardPayload,
} from "./PlanCardPayload.js";

/**
 * How the card reads the plan. Pure, and compiled into the page.
 *
 * The API decides what is used, which limit is reached and which plan fits;
 * these rules only decide how that is drawn: when the meter turns, how each
 * plan is marked, which one is put forward, and how long the card keeps
 * looking for a limit to lift.
 */

/** The answers of one month, as the meter draws them. */
export type AnswerMeter = Pick<PlanCardPayload, "used" | "allowed">;

/** How full the meter is, as a share of 1, never past it. */
export function meterShare(meter: AnswerMeter): number {
  return meter.allowed > 0 ? Math.min(1, meter.used / meter.allowed) : 0;
}

/** Answers still to use this month. */
export function answersLeft(meter: AnswerMeter): number {
  return Math.max(0, meter.allowed - meter.used);
}

/** Few are left, and some still are: the moment to say so. */
export function runningLow(meter: AnswerMeter): boolean {
  return meterShare(meter) >= LOW_FROM && answersLeft(meter) > 0;
}

/** How a plan stands beside the person's own pace and what they have saved. */
export type PlanMark = "yours" | "fits" | "small" | "none";

export function planMark(
  plan: OfferedPlan,
  payload: PlanCardPayload,
): PlanMark {
  if (plan.id === payload.planId) return "yours";
  if (plan.id === payload.fits) return "fits";
  // Too small is said of a pace that is known, never guessed; of storage it
  // is said of what is saved now.
  const paceOver = payload.perMonth !== null && plan.answers < payload.perMonth;
  if (paceOver || plan.storageBytes < payload.storageUsedBytes) return "small";
  return "none";
}

/**
 * The plan to put forward: the one the pace fits, when it is a step up; else
 * the next plan up. None when the person is already on the largest. The
 * plans arrive smallest first, so a step up is any plan after their own.
 */
export function planToOffer(payload: PlanCardPayload): OfferedPlan | null {
  const own = payload.plans.findIndex((plan) => plan.id === payload.planId);
  const bigger = payload.plans.slice(own + 1);
  return bigger.find((plan) => plan.id === payload.fits) ?? bigger[0] ?? null;
}

/** The whole days the pace is taken from: at least one. */
export function daysObserved(payload: PlanCardPayload): number {
  const days = (payload.serverNowMs - payload.periodStartedAtMs) / 86_400_000;
  return Math.max(1, Math.floor(days));
}

/** What the card can show. `standing` is all good, or running low. */
export type PlanFace = "standing" | "hold" | "fit" | "again";

/**
 * Which face a new standing brings, given the one on screen. A limit that
 * was on screen and is no longer reached has lifted: that is said once, on a
 * face of its own.
 */
export function nextPlanFace(
  showing: PlanFace | null,
  payload: PlanCardPayload,
): PlanFace {
  if (payload.limit) return "hold";
  if (showing === "hold" || showing === "again") return "again";
  return payload.topic === "plan" ? "fit" : "standing";
}

/**
 * How often the card looks while it waits for the limit to lift. Each look
 * has the API add up every source's size, so it looks less often than a
 * card whose look is one small read.
 */
export const WATCH_EVERY_MS = 30_000;
/** How long it keeps looking after the person went to choose a plan. */
export const WATCH_FOR_MS = 15 * 60_000;
/** A standing older than this when it is drawn is looked at again, once. */
export const STALE_AFTER_MS = 2 * 60_000;

/**
 * Whether the card should look again. It looks only while on hold, and only
 * for a while after the person left for Elephant: a card left open for a day
 * asks the server nothing.
 */
export function shouldWatch(
  showing: PlanFace | null,
  leftForElephantAtMs: number | null,
  nowMs: number,
): boolean {
  if (showing !== "hold" || leftForElephantAtMs === null) return false;
  return nowMs - leftForElephantAtMs < WATCH_FOR_MS;
}

/** Whether a kept result is old enough to be looked at again when drawn. */
export function isStale(payload: PlanCardPayload, nowMs: number): boolean {
  return payload.limit !== null && nowMs - payload.serverNowMs > STALE_AFTER_MS;
}

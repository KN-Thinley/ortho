import type { Transition } from "motion/react";

/**
 * Springs, expressed in Apple's terms: bounce 0 = damping ratio 1.0
 * (critically damped); visualDuration ≈ response.
 */
export const SPRING_DEFAULT: Transition = { type: "spring", bounce: 0, visualDuration: 0.35 };
/** Only after a gesture that carried momentum (e.g. a flick). */
export const SPRING_MOMENTUM: Transition = { type: "spring", bounce: 0.15, visualDuration: 0.3 };
export const FADE: Transition = { duration: 0.2, ease: "easeOut" };

/** Where a flick would come to rest (Apple's deceleration projection, rate 0.998). */
export function projectMomentum(velocityPxPerSecond: number, decelerationRate = 0.998): number {
  return ((velocityPxPerSecond / 1000) * decelerationRate) / (1 - decelerationRate);
}

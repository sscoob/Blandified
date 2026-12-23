export const SWIPE_COMMIT_X = 85;
export const SWIPE_VELOCITY_MIN_X = 35;
export const SWIPE_COMMIT_VELOCITY = 0.45; // px/ms
export const SWIPE_DEADZONE_X = 18;
export const TAP_MAX_TRAVEL = 8;
export const MAP_PAN_THRESHOLD = 6;

export type SwipeDecision = 'know' | 'learn' | null;

/**
 * Directional tint feedback while dragging a flashcard.
 * Returns null inside the +/-18px deadzone so borders never flicker near center.
 */
export function getSwipeTintDirection(dx: number, dy = 0): SwipeDecision {
  if (Math.abs(dx) <= Math.abs(dy) || Math.abs(dx) < SWIPE_DEADZONE_X) return null;
  return dx > 0 ? 'know' : 'learn';
}

/**
 * Normalized tint strength in [0, 1] after exiting the center deadzone.
 */
export function getSwipeTintStrength(dx: number): number {
  const abs = Math.abs(dx);
  if (abs < SWIPE_DEADZONE_X) return 0;
  return Math.min(1, (abs - SWIPE_DEADZONE_X) / (SWIPE_COMMIT_X - SWIPE_DEADZONE_X));
}

/**
 * Decides on pointer release whether a flashcard swipe commits left/right or snaps back.
 */
export function evaluateSwipeRelease(dx: number, velocityX: number, dy = 0): SwipeDecision {
  // A mostly vertical scroll or diagonal drift must never rate a card.
  if (Math.abs(dx) <= Math.abs(dy)) return null;
  if (dx > SWIPE_COMMIT_X || (dx > SWIPE_VELOCITY_MIN_X && velocityX > SWIPE_COMMIT_VELOCITY)) {
    return 'know';
  }
  if (dx < -SWIPE_COMMIT_X || (dx < -SWIPE_VELOCITY_MIN_X && velocityX < -SWIPE_COMMIT_VELOCITY)) {
    return 'learn';
  }
  return null;
}

/**
 * Returns true when pointer travel is small enough to count as a clean tap.
 */
export function isTapGesture(travelPx: number): boolean {
  return travelPx < TAP_MAX_TRAVEL;
}

/**
 * Suppresses Locate on Map country tap whenever the user panned (> 6px) or pinched.
 */
export function shouldSuppressMapTap(travelPx: number, hadMultiTouch: boolean): boolean {
  return hadMultiTouch || travelPx > MAP_PAN_THRESHOLD;
}

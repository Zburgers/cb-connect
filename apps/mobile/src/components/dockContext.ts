import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";

type ScrollHandler = (event: NativeSyntheticEvent<NativeScrollEvent>) => void;

/**
 * Screens report scrolling here so the glass dock can shrink while reading
 * and return on scroll up. A plain module slot (not context) keeps screens
 * hook-free; there is exactly one dock mounted at a time.
 */
export const dockScroll: { handler: ScrollHandler | null } = { handler: null };

export const DOCK_MINIMIZE_AFTER = 90;
export const DOCK_DIRECTION_SLOP = 6;

/** Next minimized state for a scroll offset change (ignores tiny jitters, always expands near the top). */
export function nextDockMinimized(current: boolean, previousY: number, y: number): boolean {
  if (y < DOCK_MINIMIZE_AFTER / 2) return false;
  if (y > DOCK_MINIMIZE_AFTER && y > previousY + DOCK_DIRECTION_SLOP) return true;
  if (y < previousY - DOCK_DIRECTION_SLOP) return false;
  return current;
}

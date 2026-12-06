// Extra touch area for buttons smaller than Apple's 44-point minimum.
import { MIN_TOUCH_TARGET } from '../../brand/layout';

/** The most touch area added on any one side, so neighbours don't swallow each other's taps. */
export const MAX_SLOP = 12;

export type Slop = { top: number; bottom: number; left: number; right: number };

/** The touch area to add around a button of this size, or undefined when it is big enough. */
export function slopFor(width: number, height: number): Slop | undefined {
  const side = (size: number) => Math.min(MAX_SLOP, Math.max(0, Math.ceil((MIN_TOUCH_TARGET - size) / 2)));
  const x = side(width);
  const y = side(height);
  return x || y ? { top: y, bottom: y, left: x, right: x } : undefined;
}

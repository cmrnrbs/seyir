// Moving focus with the arrow keys of the remote.
import { Key } from './keys';

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type Direction = 'left' | 'right' | 'up' | 'down';

export const DIRECTION_OF: Record<number, Direction | undefined> = {
  [Key.left]: 'left',
  [Key.up]: 'up',
  [Key.right]: 'right',
  [Key.down]: 'down',
};

/** Index of the best candidate in the given direction, or -1 if there is none. */
export function nearest(from: Box, candidates: Box[], direction: Direction): number {
  const horizontal = direction === 'left' || direction === 'right';
  const sign = direction === 'left' || direction === 'up' ? -1 : 1;
  // "along" is the axis being moved on, "across" the other one.
  const along = (box: Box) => (horizontal ? [box.left, box.width] : [box.top, box.height]) as [number, number];
  const across = (box: Box) => (horizontal ? [box.top, box.height] : [box.left, box.width]) as [number, number];
  const centre = ([start, size]: [number, number]) => start + size / 2;

  let best = -1;
  let bestScore = Infinity;
  let bestInRow = false;
  candidates.forEach((candidate, index) => {
    const ahead = sign * (centre(along(candidate)) - centre(along(from)));
    if (ahead < along(from)[1] / 2) return;
    const [a, aSize] = across(from);
    const [b, bSize] = across(candidate);
    const gap = Math.max(a, b) - Math.min(a + aSize, b + bSize);
    const score = ahead + Math.max(0, gap) * 3 + Math.abs(centre(across(candidate)) - centre(across(from))) * 0.3;
    // Left and right stay in the row while it goes on, however far the next one is: something wide above or below
    // has its middle nearer than a button at the other end of the row.
    const inRow = horizontal && gap < 0;
    if (inRow === bestInRow ? score < bestScore : inRow) {
      best = index;
      bestScore = score;
      bestInRow = inRow;
    }
  });
  return best;
}

const FOCUSABLE =
  'a[href], button, input:not([type="hidden"]), select, textarea, video, [tabindex]:not([tabindex="-1"]), [onclick], [role="button"]';

export function focusableElements(root: ParentNode): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((element) => {
    if ((element as HTMLButtonElement).disabled) return false;
    const box = element.getBoundingClientRect();
    if (box.width < 2 || box.height < 2 || box.bottom < -innerHeight || box.top > innerHeight * 2) return false;
    return getComputedStyle(element).visibility !== 'hidden';
  });
}

export function moveFocus(direction: Direction, elements: HTMLElement[], current: HTMLElement | null): HTMLElement | null {
  let target: HTMLElement | undefined;
  if (current && elements.includes(current)) {
    const boxes = elements.map((element) => element.getBoundingClientRect());
    target = elements[nearest(current.getBoundingClientRect(), boxes, direction)];
  } else {
    target =
      elements.find((element) => {
        const box = element.getBoundingClientRect();
        return box.top >= 0 && box.bottom <= innerHeight;
      }) ?? elements[0];
  }
  if (!target) return null;
  if (!target.matches('a[href], button, input, select, textarea, [tabindex]')) target.tabIndex = -1;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  return target;
}

export function isTextField(element: Element | null): boolean {
  if (element instanceof HTMLTextAreaElement) return true;
  if (element instanceof HTMLInputElement) return /^(text|search|url|email|tel|password|number)$/.test(element.type);
  return element instanceof HTMLElement && element.isContentEditable;
}

/** True when the arrow key should move the text cursor instead of the focus. */
export function staysInField(element: Element | null, direction: Direction): boolean {
  if (!isTextField(element)) return false;
  if (!(element instanceof HTMLInputElement)) return true;
  if (direction === 'left') return (element.selectionStart ?? 0) > 0;
  if (direction === 'right') return (element.selectionEnd ?? element.value.length) < element.value.length;
  return false;
}

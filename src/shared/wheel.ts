// The wheel of the Magic Remote. The TV's browser delivers its `wheel` events to the page but never
// scrolls anything by itself (measured on the TV: neither on sites nor on the start screen, and the
// same goes for Page Down and for scroll gestures), so the page is scrolled here. This is shared by
// the start screen and the injected script.

/** What one notch of the wheel moves, compared with what the wheel reports (120 a notch). */
const SPEED = 1.5;
/** How much of the distance still to go is covered in each frame. */
const EASE = 0.28;

const LINE_PX = 40;

interface Run {
  goal: number;
  frame: number;
}

const runs = new WeakMap<Element, Run>();

const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), max);
const reach = (element: Element) => element.scrollHeight - element.clientHeight;

/** A box the viewer can scroll with the wheel: it overflows and the style lets it scroll. */
function scrolls(element: Element, direction: number): boolean {
  if (!/^(auto|scroll|overlay)$/.test(getComputedStyle(element).overflowY)) return false;
  return direction > 0 ? element.scrollTop < reach(element) - 1 : element.scrollTop > 0;
}

/** The page itself, unless the page took scrolling away from the viewer. */
function pageScrolls(direction: number): Element | null {
  const root = document.scrollingElement;
  if (!root) return null;
  const hidden = (element: Element | null) => !!element && getComputedStyle(element).overflowY === 'hidden';
  const html = document.documentElement;
  // What `body` says goes to the page only when `html` says nothing.
  const lock = hidden(html) || (getComputedStyle(html).overflowY === 'visible' && hidden(document.body));
  if (lock) return null;
  return direction > 0 ? (root.scrollTop < reach(root) - 1 ? root : null) : root.scrollTop > 0 ? root : null;
}

/** The box under the pointer that takes the wheel, from the innermost one outwards. */
function scrollerFor(event: WheelEvent, direction: number): Element | null {
  for (const node of event.composedPath()) {
    if (!(node instanceof Element) || node === document.documentElement || node === document.body) continue;
    if (scrolls(node, direction)) return node;
  }
  return pageScrolls(direction);
}

function roll(element: Element, distance: number): void {
  const run = runs.get(element) ?? { goal: element.scrollTop, frame: 0 };
  // Several notches in a row add up, even before the first has finished.
  run.goal = clamp((run.frame ? run.goal : element.scrollTop) + distance, reach(element));
  runs.set(element, run);
  if (run.frame) return;
  const step = () => {
    const left = run.goal - element.scrollTop;
    if (Math.abs(left) <= 1) {
      element.scrollTop = run.goal;
      run.frame = 0;
      return;
    }
    // Always at least a pixel, so that the end of a roll is not a crawl.
    element.scrollTop += Math.abs(left * EASE) < 1 ? Math.sign(left) : left * EASE;
    run.frame = requestAnimationFrame(step);
  };
  run.frame = requestAnimationFrame(step);
}

/** Scrolls the page, or the box under the pointer, with the wheel. */
export function enableWheelScroll(): void {
  window.addEventListener(
    'wheel',
    (event) => {
      // The wheel with Ctrl is zoom, and a page that used the wheel itself keeps it.
      if (!event.isTrusted || event.defaultPrevented || event.ctrlKey || event.deltaY === 0) return;
      const direction = Math.sign(event.deltaY);
      const scroller = scrollerFor(event, direction);
      if (!scroller) return;
      const unit = event.deltaMode === 1 ? LINE_PX : event.deltaMode === 2 ? scroller.clientHeight : 1;
      event.preventDefault();
      roll(scroller, event.deltaY * unit * SPEED);
    },
    { passive: false },
  );
}

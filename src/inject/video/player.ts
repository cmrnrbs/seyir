// TV player mode. The <video> stays where it is in the page, so the site's cookies,
// Referer and streaming code keep working; it is only drawn over everything else,
// with controls made for a remote. A player inside a frame is drawn over the page the
// same way, but keeps its own controls.
import { t } from '../../shared/i18n';
import { icon, type IconName } from '../../shared/icons';
import { Key } from '../../shared/keys';
import { DIRECTION_OF, focusableElements, moveFocus } from '../../shared/spatial';
import { button, element, type Ui } from '../ui';
import { createPlayback } from './playback';
import { formatTime, seekTarget } from './time';

type Styles = [property: string, value: string][];

const PAGE_CSS =
  'html { background: #000 !important; overflow: hidden !important; } html * { visibility: hidden !important; }';

const FILL_STYLES: Styles = [
  ['position', 'fixed'], ['left', '0'], ['top', '0'], ['width', '100vw'], ['height', '100vh'],
  ['min-width', '0'], ['min-height', '0'], ['max-width', 'none'], ['max-height', 'none'],
  ['margin', '0'], ['padding', '0'], ['border', '0'], ['transform', 'none'], ['object-fit', 'contain'],
  ['background', '#000'], ['opacity', '1'], ['display', 'block'], ['visibility', 'visible'], ['z-index', '2147483646'],
];

// Anything on an ancestor that would trap a fixed element inside it, or clip or fade it.
const ANCESTOR_STYLES: Styles = [
  ['transform', 'none'], ['translate', 'none'], ['scale', 'none'], ['rotate', 'none'], ['filter', 'none'],
  ['backdrop-filter', 'none'], ['perspective', 'none'], ['contain', 'none'], ['content-visibility', 'visible'],
  ['container-type', 'normal'], ['will-change', 'auto'], ['clip-path', 'none'], ['opacity', '1'], ['animation', 'none'],
];

/** Sets styles through the CSSOM (allowed under a strict CSP) and returns the undo. */
function override(target: HTMLElement, styles: Styles): () => void {
  const saved = target.style.cssText;
  for (const [property, value] of styles) target.style.setProperty(property, value, 'important');
  return () => {
    target.style.cssText = saved;
  };
}

function ancestors(node: Node): HTMLElement[] {
  const found: HTMLElement[] = [];
  for (let current = node.parentNode; current && current !== document; current = current.parentNode) {
    if (current instanceof ShadowRoot) current = current.host;
    if (current instanceof HTMLElement && current !== document.documentElement) found.push(current);
  }
  return found;
}

/** Draws one element over the whole page, and returns the undo. */
function cover(target: HTMLElement, onGone: () => void): () => void {
  const undo = [override(target, FILL_STYLES), ...ancestors(target).map((parent) => override(parent, ANCESTOR_STYLES))];
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(PAGE_CSS);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  // Sites remove or restyle their player behind our back.
  const watch = window.setInterval(() => {
    if (!target.isConnected) return onGone();
    if (target.style.position !== 'fixed') for (const [property, value] of FILL_STYLES) target.style.setProperty(property, value, 'important');
  }, 500);
  return () => {
    clearInterval(watch);
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((other) => other !== sheet);
    undo.reverse().forEach((step) => step());
  };
}

/** `onLeave` runs when the viewer closes the player, and not when the site takes its video away. */
export function createPlayer(ui: Ui, onLeave: () => void = () => {}) {
  /** What is covering the page now. handleKey returns false to leave a key its default action. */
  let session: { end: () => void; handleKey: (event: KeyboardEvent) => boolean } | null = null;

  /** Puts our own layer on the page, and lets the styles know a player is up. */
  const show = (layer: HTMLElement) => {
    // An offer to open the player has no place on top of it.
    ui.dismiss();
    ui.root.append(layer);
    (ui.root.host as HTMLElement).dataset.playing = '';
    return () => {
      layer.remove();
      delete (ui.root.host as HTMLElement).dataset.playing;
    };
  };

  /** The site's own full screen would cover our controls, and would be left behind when our player closes. */
  const leaveFullScreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  };

  const exit = () => {
    if (!session) return;
    session.end();
    session = null;
    leaveFullScreen();
  };
  const leave = () => {
    exit();
    onLeave();
  };

  /** `owned` means we created the video ourselves, to play a bare stream address. */
  const enter = (video: HTMLVideoElement, owned = false) => {
    exit();
    leaveFullScreen();
    ui.attach();
    const uncover = cover(video, exit);
    const hadControls = video.controls;
    video.controls = false;

    // Title and controls share one layer, so they show and hide together.
    const controls = element('div', 'player');
    const heading = element('div', 'heading');
    heading.append(element('span', 'title', document.title), element('span', 'hint', t('player.hint')));
    const bottom = element('div', 'controls');
    const timeline = element('div', 'timeline');
    const elapsed = element('span');
    const total = element('span');
    const progress = element('div', 'progress');
    const fill = element('div', 'fill');
    const peek = element('div', 'peek');
    peek.hidden = true;
    progress.append(fill, peek);
    timeline.append(elapsed, progress, total);
    const buttons = element('div', 'buttons');
    bottom.append(timeline, buttons);
    controls.append(heading, bottom);

    /** While the timeline is held down, it shows where the pointer is instead of where the video is. */
    let scrubbing = false;
    let hideTimer = 0;
    const wake = () => {
      controls.hidden = false;
      clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => {
        if (film.paused() || scrubbing) return;
        (ui.root.activeElement as HTMLElement | null)?.blur();
        controls.hidden = true;
      }, 4_000);
    };
    const toggle = () => {
      if (film.paused()) void film.play().catch(() => ui.toast(t('player.failed')));
      else film.pause();
      wake();
    };
    const seekTo = (time: number) => {
      const { seekable } = video;
      const start = seekable.length ? seekable.start(0) : 0;
      const end = seekable.length ? seekable.end(seekable.length - 1) : video.duration || video.currentTime;
      video.currentTime = seekTarget(time, 0, start, end);
      wake();
    };
    const seek = (delta: number) => seekTo(video.currentTime + delta);
    const subtitles = () => {
      const tracks = [...video.textTracks].filter((track) => track.kind === 'subtitles' || track.kind === 'captions');
      if (!tracks.length) return ui.toast(t('player.noSubtitles'));
      // Cycle: first track, second, ..., off.
      const next = tracks.findIndex((track) => track.mode === 'showing') + 1;
      tracks.forEach((track, index) => {
        track.mode = index === next ? 'showing' : 'disabled';
      });
      ui.toast(tracks[next] ? t('player.subtitle', { name: tracks[next].label || tracks[next].language || next + 1 }) : t('player.subtitleOff'));
    };

    const tool = (label: string, name: IconName, onPress: () => void) => {
      const node = button(label, onPress, name);
      node.className = 'tool';
      return node;
    };
    const playButton = tool(t('player.playPause'), 'play', toggle);
    playButton.dataset.action = 'toggle';
    buttons.append(
      tool(t('player.back10'), 'rewind', () => seek(-10)),
      playButton,
      tool(t('player.forward10'), 'fastForward', () => seek(10)),
      tool(t('player.subtitles'), 'captions', subtitles),
      tool(t('menu.close'), 'close', leave),
    );
    const hide = show(controls);

    const showAt = (time: number) => {
      elapsed.textContent = formatTime(time);
      fill.style.width = video.duration ? `${(time / video.duration) * 100}%` : '0';
    };
    const update = () => {
      const live = video.duration === Infinity;
      timeline.classList.toggle('live', live);
      total.textContent = live ? '' : formatTime(video.duration);
      if (scrubbing) return;
      if (!live) return showAt(video.currentTime);
      elapsed.textContent = 'CANLI';
      fill.style.width = '0';
    };

    // Pressing the timeline goes there. Held down, it can still be moved to another spot before letting go,
    // so that a stream is asked for one place only.
    const pointedAt = (event: PointerEvent): number => {
      const box = progress.getBoundingClientRect();
      const share = Math.min(Math.max((event.clientX - box.left) / box.width, 0), 1);
      peek.style.left = `${share * 100}%`;
      const time = share * video.duration;
      peek.textContent = formatTime(time);
      return time;
    };
    const release = () => {
      scrubbing = false;
      progress.classList.remove('held');
      update();
    };
    progress.addEventListener('pointerdown', (event) => {
      if (!event.isTrusted || event.button !== 0 || !Number.isFinite(video.duration)) return;
      event.preventDefault();
      progress.setPointerCapture(event.pointerId);
      scrubbing = true;
      progress.classList.add('held');
      showAt(pointedAt(event));
    });
    progress.addEventListener('pointermove', (event) => {
      if (!Number.isFinite(video.duration)) return;
      peek.hidden = false;
      const time = pointedAt(event);
      if (scrubbing) showAt(time);
    });
    progress.addEventListener('pointerup', (event) => {
      if (!scrubbing) return;
      seekTo(pointedAt(event));
      release();
    });
    progress.addEventListener('pointercancel', release);
    progress.addEventListener('pointerleave', () => (peek.hidden = true));
    // Presses on our controls are none of the page's business: many sites answer any click with an ad.
    for (const name of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click']) controls.addEventListener(name, (event) => event.stopPropagation());

    const showState = () => playButton.firstElementChild!.replaceWith(icon(film.paused() ? 'play' : 'pause'));
    const film = createPlayback(video, ui.root, showState);
    const onClick = (event: MouseEvent) => {
      if (!event.composedPath().includes(video)) return;
      // Keep the site's own click handlers (and their popups) out of it.
      event.preventDefault();
      event.stopImmediatePropagation();
      toggle();
    };
    for (const name of ['timeupdate', 'durationchange', 'loadedmetadata']) video.addEventListener(name, update);
    for (const name of ['play', 'pause']) video.addEventListener(name, showState);
    window.addEventListener('click', onClick, true);
    window.addEventListener('mousemove', wake, true);

    const handleKey = (event: KeyboardEvent): boolean => {
      const focused = ui.root.activeElement as HTMLElement | null;
      const inControls = Boolean(focused && !controls.hidden && controls.contains(focused));
      const direction = DIRECTION_OF[event.keyCode];

      switch (event.keyCode) {
        case Key.back:
        case Key.stop:
          leave();
          break;
        case Key.ok:
          if (inControls) return false;
          toggle();
          break;
        case Key.left:
        case Key.right:
          if (inControls) {
            moveFocus(direction!, focusableElements(ui.root).filter((item) => controls.contains(item)), focused);
            wake();
          } else seek(event.keyCode === Key.left ? -10 : 10);
          break;
        case Key.up:
          wake();
          controls.querySelector<HTMLElement>('[data-action="toggle"]')?.focus();
          break;
        case Key.down:
          focused?.blur();
          wake();
          break;
        case Key.play:
          void film.play().catch(() => {});
          wake();
          break;
        case Key.pause:
          film.pause();
          wake();
          break;
        case Key.rewind:
          seek(-30);
          break;
        case Key.fastForward:
          seek(30);
          break;
      }
      return true;
    };

    session = {
      handleKey,
      end() {
        clearTimeout(hideTimer);
        for (const name of ['timeupdate', 'durationchange', 'loadedmetadata']) video.removeEventListener(name, update);
        for (const name of ['play', 'pause']) video.removeEventListener(name, showState);
        window.removeEventListener('click', onClick, true);
        window.removeEventListener('mousemove', wake, true);
        hide();
        film.end();
        video.controls = hadControls;
        uncover();
        if (owned) {
          video.pause();
          video.removeAttribute('src');
          video.load();
          video.remove();
        }
      },
    };
    void film.play().catch(() => {});
    update();
    showState();
    wake();
  };

  /**
   * A player in a frame from elsewhere. It stays where the site put it, because many
   * refuse to open on their own, and we cannot reach inside it: it only fills the
   * screen, and is worked with the pointer through its own buttons.
   */
  const enterFrame = (frame: HTMLIFrameElement) => {
    exit();
    leaveFullScreen();
    ui.attach();
    const uncover = cover(frame, exit);
    const layer = element('div', 'player');
    const leaveButton = button(t('player.leave'), leave, 'close');
    leaveButton.className = 'leave';
    layer.append(leaveButton);
    const hide = show(layer);
    const dim = window.setTimeout(() => leaveButton.classList.add('dim'), 5_000);

    // Keys go to whatever has focus, and a click inside the frame moves it there.
    // Take it back a moment later, or Back would never reach us again.
    let reclaim = 0;
    const onBlur = () => {
      clearTimeout(reclaim);
      reclaim = window.setTimeout(() => frame.blur(), 800);
    };
    window.addEventListener('blur', onBlur);
    frame.blur();

    session = {
      handleKey(event) {
        const focused = ui.root.activeElement as HTMLElement | null;
        if (event.keyCode === Key.back || event.keyCode === Key.stop) leave();
        else if (event.keyCode === Key.ok && focused === leaveButton) return false;
        else if (event.keyCode === Key.up) leaveButton.focus();
        else if (event.keyCode === Key.down) focused?.blur();
        return true;
      },
      end() {
        clearTimeout(dim);
        clearTimeout(reclaim);
        window.removeEventListener('blur', onBlur);
        hide();
        uncover();
      },
    };
  };

  const handleKey = (event: KeyboardEvent): boolean => session?.handleKey(event) ?? false;

  return { enter, enterFrame, exit, handleKey, active: () => session !== null };
}

export type Player = ReturnType<typeof createPlayer>;

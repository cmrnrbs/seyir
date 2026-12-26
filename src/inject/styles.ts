// The look of the menu, the video button, the toast and the TV player. Sizes are in
// em and scale with the screen width (1em is 24px at 1920px). The page's own rules
// can reach the host element, so everything on it is !important. Accent colours
// (--a, --b) are set on the host from the settings. Chrome 108: no nesting.
export const CSS = `
  :host {
    all: initial !important; position: fixed !important; inset: 0 !important; display: block !important;
    visibility: visible !important; pointer-events: none !important; z-index: 2147483647 !important;
    font-size: clamp(14px, 1.25vw, 40px) !important;
    --text: #f5f6ff !important; --muted: #a3abc8 !important; --line: rgba(255, 255, 255, .12) !important;
    --surface: #121629 !important; --surface-top: #1a1f3a !important; --raised: rgba(255, 255, 255, .09) !important;
    --hover: rgba(255, 255, 255, .17) !important; --ring: #fff !important;
  }
  :host([data-theme="light"]) {
    --text: #141833 !important; --muted: #565f80 !important; --line: rgba(20, 24, 51, .12) !important;
    --surface: #eef1fb !important; --surface-top: #ffffff !important; --raised: rgba(20, 24, 51, .07) !important;
    --hover: rgba(20, 24, 51, .13) !important; --ring: #141833 !important;
  }
  [hidden] { display: none !important; }
  * { box-sizing: border-box; }
  .top, .toast, .player, .fab {
    position: absolute; color: var(--text);
    /* The TV's own font by name: the simulator draws a bare "sans-serif" with serifs. */
    font: 1em/1.3 "LG Smart UI Regular", "LG Smart UI", system-ui, sans-serif;
  }
  .icon { width: 1.3em; height: 1.3em; flex: none; }

  button {
    display: flex; align-items: center; justify-content: center; gap: .45em; margin: 0; padding: .6em 1.1em;
    border: 0; border-radius: .9em; background: var(--raised); color: var(--text); font: inherit;
    white-space: nowrap; cursor: pointer; transition: transform .12s;
  }
  button:hover { background: var(--hover); }
  /* What the remote is on: filled, ringed and a little bigger. Readable from the sofa. */
  button:focus {
    outline: .12em solid var(--ring); outline-offset: .1em; transform: scale(1.07);
    background: linear-gradient(135deg, var(--a), var(--b)); color: #fff; box-shadow: 0 .4em 1.2em -.2em var(--a);
  }
  .tool { position: relative; flex-direction: column; gap: .15em; min-width: 4.4em; padding: .5em .6em; background: transparent; }
  .tool .icon { width: 1.8em; height: 1.8em; }
  .tool .label { font-size: .72em; }

  /* The menu: a bar floating over the top of the page. */
  .top { top: 0; left: 0; right: 0; padding: .9em 1.4em 0; pointer-events: none; }
  .bar, .panel {
    pointer-events: auto; border: .1em solid transparent; border-radius: 1.3em; box-shadow: 0 .6em 2em rgba(0, 0, 0, .45);
    background:
      linear-gradient(180deg, var(--surface-top), var(--surface)) padding-box,
      linear-gradient(120deg, var(--a), var(--line) 40%, var(--line) 60%, var(--b)) border-box,
      var(--surface);
  }
  .beside { position: absolute; inset: 0; pointer-events: auto; }
  .bar { display: flex; align-items: center; gap: .2em; padding: .45em .55em; }
  .address {
    flex: 1; min-width: 0; display: flex; align-items: center; gap: .6em; height: 3.1em; margin: 0 .7em;
    padding: 0 .3em 0 1.1em; border: .14em solid transparent; border-radius: 2em; background: var(--raised);
  }
  .address:has(input:focus) { border-color: var(--a); box-shadow: 0 0 0 .14em var(--ring), 0 .4em 1.4em -.2em var(--a); }
  .address input { flex: 1; min-width: 0; padding: 0; border: 0; outline: 0; background: transparent; color: inherit; font: inherit; }
  .address button { height: 2.4em; border-radius: 2em; background: linear-gradient(135deg, var(--a), var(--b)); color: #fff; }
  .badge {
    position: absolute; top: .15em; right: .35em; min-width: 1.6em; padding: 0 .35em; border-radius: 1em;
    background: linear-gradient(135deg, var(--a), var(--b)); color: #fff; font-size: .6em; line-height: 1.6em; text-align: center;
  }
  .badge:empty { display: none; }
  .on .icon { color: #1fbf86; }
  .on:focus .icon { color: #fff; }

  .panel { display: flex; flex-direction: column; gap: .35em; width: min(34em, 100%); margin: .6em 0 0 auto; padding: .7em; }
  /* The short list of the More button does not need the width of a list of video titles. */
  .panel.narrow { width: min(19em, 100%); }
  .panel p { margin: .1em .5em .3em; color: var(--muted); font-size: .8em; white-space: normal; }
  .panel button { justify-content: flex-start; width: 100%; padding: .75em 1em; }
  .panel button:focus { transform: scale(1.02); }
  .panel .label { overflow: hidden; text-overflow: ellipsis; }

  /* Shown on the right edge while the page has a video to play. */
  .fab {
    right: 1.4em; top: 50%; width: 4em; height: 4em; margin-top: -2em; padding: 0; border-radius: 50%; pointer-events: auto;
    background: linear-gradient(135deg, var(--a), var(--b)); color: #fff;
    box-shadow: 0 .5em 1.6em rgba(0, 0, 0, .45), 0 0 0 .3em rgba(255, 255, 255, .25);
  }
  /* A white ring would vanish on a light page. */
  :host([data-theme="light"]) .fab { box-shadow: 0 .5em 1.6em rgba(20, 24, 51, .3), 0 0 0 .3em rgba(20, 24, 51, .14); }
  .fab:hover { background: linear-gradient(135deg, var(--a), var(--b)); transform: scale(1.1); }
  .fab:focus { transform: scale(1.14); }
  .fab .icon { width: 2em; height: 2em; margin-left: .15em; }
  .fab .label { display: none; }
  .fab::after {
    content: ""; position: absolute; bottom: -1em; left: 50%; width: 1.3em; height: .45em; margin-left: -.65em;
    border-radius: 1em; background: #2fbf71; box-shadow: 0 0 0 .14em rgba(0, 0, 0, .5);
  }
  .top:not([hidden]) ~ .fab, :host([data-playing]) .fab { display: none; }

  .toast {
    left: 50%; bottom: 9em; transform: translateX(-50%); display: flex; align-items: center; gap: 1em;
    max-width: 92%; padding: .5em .55em .5em 1.4em; border: .1em solid transparent; border-radius: 3em;
    box-shadow: 0 .6em 2em rgba(0, 0, 0, .45); pointer-events: auto; white-space: nowrap;
    background:
      linear-gradient(180deg, var(--surface-top), var(--surface)) padding-box,
      linear-gradient(120deg, var(--a), var(--b)) border-box;
  }
  .toast > span { overflow: hidden; padding: .5em 0; text-overflow: ellipsis; }
  .toast > span:only-child { padding-right: .8em; }
  .toast button { border-radius: 3em; background: linear-gradient(135deg, var(--a), var(--b)); color: #fff; }
  .toast.persistent { bottom: 1.8em; width: max-content; }

  /* The TV player: title above, timeline and buttons below, the video behind. Always dark. */
  .player {
    inset: 0; pointer-events: none;
    --text: #fff; --muted: #c3c9e0; --raised: rgba(255, 255, 255, .14); --hover: rgba(255, 255, 255, .24); --ring: #fff;
  }
  /* The only thing of ours over an embedded player; it fades but stays reachable. */
  .leave { position: absolute; top: 1.2em; left: 1.5em; pointer-events: auto; background: rgba(5, 6, 16, .8); }
  .leave.dim { opacity: .35; }
  .leave:hover, .leave:focus { opacity: 1; background: linear-gradient(135deg, var(--a), var(--b)); }
  .heading {
    position: absolute; top: 0; left: 0; right: 0; display: flex; justify-content: space-between; gap: 2em;
    padding: 1.6em 2.5em 4em; background: linear-gradient(rgba(5, 6, 16, .85), rgba(5, 6, 16, 0));
  }
  .heading .title { overflow: hidden; font-size: 1.25em; white-space: nowrap; text-overflow: ellipsis; }
  .heading .hint { flex: none; color: var(--muted); }
  .controls {
    position: absolute; left: 0; right: 0; bottom: 0; padding: 4em 2.5em 1.3em; pointer-events: auto;
    background: linear-gradient(rgba(5, 6, 16, 0), rgba(5, 6, 16, .92));
  }
  .timeline { display: flex; align-items: center; gap: 1.2em; font-variant-numeric: tabular-nums; }
  .progress { position: relative; flex: 1; height: .4em; border-radius: 1em; background: rgba(255, 255, 255, .22); cursor: pointer; }
  /* The line is thin; what can be pressed is as tall as a button, for a pointer that is held in the air. */
  .progress::before { content: ""; position: absolute; inset: -1.3em 0 -1em; }
  .fill { position: relative; width: 0; height: 100%; border-radius: 1em; background: linear-gradient(90deg, var(--a), var(--b)); }
  .fill::after {
    content: ""; position: absolute; top: 50%; right: -.45em; width: .9em; height: .9em; margin-top: -.45em;
    border-radius: 50%; background: #fff;
  }
  .progress:hover .fill::after, .progress.held .fill::after { transform: scale(1.5); }
  /* The time the pointer is at. */
  .peek {
    position: absolute; bottom: 1.5em; transform: translateX(-50%); padding: .2em .7em; border-radius: 1em; pointer-events: none;
    background: linear-gradient(135deg, var(--a), var(--b)); color: #fff; font-size: .9em; box-shadow: 0 .3em 1em rgba(0, 0, 0, .5);
  }
  .live .progress { visibility: hidden; }
  .buttons { display: flex; justify-content: center; align-items: center; gap: 1em; margin-top: .9em; }
  .buttons .tool { min-width: 6.4em; gap: .35em; }
  .buttons .tool .icon { box-sizing: border-box; width: 3em; height: 3em; padding: .35em; }
  /* Playing is what the row is for: it stands out from the rest. */
  .buttons [data-action="toggle"] .icon { padding: .75em; border-radius: 50%; background: linear-gradient(135deg, var(--a), var(--b)); color: #fff; }
  .buttons [data-action="toggle"]:focus .icon, .buttons [data-action="toggle"]:hover .icon { background: rgba(255, 255, 255, .2); }
`;

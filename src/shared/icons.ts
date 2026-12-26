// Line icons on a 24×24 grid, built with DOM calls so a page's security policy
// (no innerHTML) does not get in the way.
const PATHS = {
  back: 'M19.5 12H4.8M11.3 5.5 4.8 12l6.5 6.5',
  forward: 'M4.5 12h14.7M12.7 5.5l6.5 6.5-6.5 6.5',
  reload: 'M20 12a8 8 0 1 1-2.35-5.65L20 8.7M20 3.9v4.8h-4.8',
  plus: 'M12 5v14M5 12h14',
  gear: 'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4ZM10.33 5.31L10.51 3.02L13.49 3.02L13.67 5.31L15.55 6.08L17.29 4.6L19.4 6.71L17.92 8.45L18.69 10.33L20.98 10.51L20.98 13.49L18.69 13.67L17.92 15.55L19.4 17.29L17.29 19.4L15.55 17.92L13.67 18.69L13.49 20.98L10.51 20.98L10.33 18.69L8.45 17.92L6.71 19.4L4.6 17.29L6.08 15.55L5.31 13.67L3.02 13.49L3.02 10.51L5.31 10.33L6.08 8.45L4.6 6.71L6.71 4.6L8.45 6.08Z',
  left: 'M15 6l-6 6 6 6',
  right: 'M9 6l6 6-6 6',
  home: 'M3.2 11.2 10.7 4.6a2 2 0 0 1 2.6 0l7.5 6.6M5.5 9.4V18a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V9.4M9.8 20v-4.3a2.2 2.2 0 0 1 4.4 0V20',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.5 15.5 20 20',
  lock: 'M7.3 10.5h9.4a2.3 2.3 0 0 1 2.3 2.3v5.1a2.3 2.3 0 0 1-2.3 2.3H7.3a2.3 2.3 0 0 1-2.3-2.3V12.8a2.3 2.3 0 0 1 2.3-2.3ZM8.2 10.5V7.6a3.8 3.8 0 0 1 7.6 0v2.9',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9S14.5 18.5 12 21c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3Z',
  video: 'M5.8 5h12.4a2.8 2.8 0 0 1 2.8 2.8v8.4a2.8 2.8 0 0 1-2.8 2.8H5.8a2.8 2.8 0 0 1-2.8-2.8V7.8a2.8 2.8 0 0 1 2.8-2.8ZM10.2 9.3v5.4l4.7-2.7Z',
  shield: 'M12 3l8 3v6c0 4.5-3.5 7.7-8 9-4.5-1.3-8-4.5-8-9V6ZM8.5 12l2.5 2.5 4.5-5',
  shieldOff: 'M12 3l8 3v6c0 4.5-3.5 7.7-8 9-4.5-1.3-8-4.5-8-9V6ZM4 4l16 16',
  close: 'M6 6l12 12M18 6 6 18',
  star: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9Z',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20a7.5 7.5 0 0 1 15 0',
  trash: 'M4.3 6.8h15.4M9 6.8V5.6A1.6 1.6 0 0 1 10.6 4h2.8A1.6 1.6 0 0 1 15 5.6v1.2M6.2 6.8 7 18a2.1 2.1 0 0 0 2.1 2h5.8A2.1 2.1 0 0 0 17 18l.8-11.2M10 10.8v5.2M14 10.8v5.2',
  edit: 'M4.3 19.7l.9-4.2L15.7 5a2 2 0 0 1 2.8 0l.5.5a2 2 0 0 1 0 2.8L8.5 18.8ZM13.8 6.9l3.3 3.3',
  check: 'M5 12.5 9.5 17 19 7.5',
  play: 'M8.2 5.6v12.8L18.8 12Z',
  pause: 'M8.4 6v12M15.6 6v12',
  rewind: 'M12 4.4a8.1 8.1 0 1 1-8.1 8.1M14.7 1.7 12 4.4l2.7 2.7M8.7 10.9l1.5-1v5.3M14.1 9.9a1.6 1.6 0 0 1 1.6 1.6v2.1a1.6 1.6 0 0 1-3.2 0v-2.1a1.6 1.6 0 0 1 1.6-1.6Z',
  fastForward: 'M12 4.4a8.1 8.1 0 1 0 8.1 8.1M9.3 1.7 12 4.4 9.3 7.1M8.7 10.9l1.5-1v5.3M14.1 9.9a1.6 1.6 0 0 1 1.6 1.6v2.1a1.6 1.6 0 0 1-3.2 0v-2.1a1.6 1.6 0 0 1 1.6-1.6Z',
  captions: 'M5.8 5h12.4a2.8 2.8 0 0 1 2.8 2.8v8.4a2.8 2.8 0 0 1-2.8 2.8H5.8a2.8 2.8 0 0 1-2.8-2.8V7.8a2.8 2.8 0 0 1 2.8-2.8ZM7 11.2h3.2M13.4 11.2H17M7 14.9h6M16.2 14.9h.8',
  link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
  window: 'M5.8 5h12.4a2.8 2.8 0 0 1 2.8 2.8v8.4a2.8 2.8 0 0 1-2.8 2.8H5.8a2.8 2.8 0 0 1-2.8-2.8V7.8a2.8 2.8 0 0 1 2.8-2.8ZM3 9.6h18',
  more: 'M5.5 12h.01M12 12h.01M18.5 12h.01',
  external: 'M14 4h6v6M20 4l-8.8 8.8M18 14v3.8a2.2 2.2 0 0 1-2.2 2.2H6.2A2.2 2.2 0 0 1 4 17.8V8.2A2.2 2.2 0 0 1 6.2 6H10',
  history: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 7.5V12l3 2',
} as const;

export type IconName = keyof typeof PATHS;

/** The few that are not drawn with the usual line: thick bars and dots, and the finer line that a number needs. */
const WIDTHS: Partial<Record<IconName, string>> = { pause: '4.2', more: '3.6', play: '2.4', rewind: '1.6', fastForward: '1.6' };

export function icon(name: IconName): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', PATHS[name]);
  path.setAttribute('fill', name === 'play' ? 'currentColor' : 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', WIDTHS[name] ?? '1.9');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  return svg;
}

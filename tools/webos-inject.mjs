// How webOS's web app manager injects webOSUserScripts/userScript.js, as read from its
// open-source code: main frame only, once per page, after DOMContentLoaded.
// Not yet confirmed on a TV.
export function wrapLikeWebOS(source) {
  return `if (window.top === window) {
  window.addEventListener('DOMContentLoaded', () => setTimeout(() => {\n${source}\n}, 0), { once: true });
}`;
}

// What can be done without control of the network: hide ad boxes, remove ad frames
// and scripts, and refuse requests the page makes after we are injected.
import type { Matcher } from '../shared/filters';

export function installAdblock(matcher: Matcher): void {
  const sheet = new CSSStyleSheet();
  for (const selector of matcher.selectorsFor(location.hostname)) {
    try {
      // One rule each, so that one bad selector does not take the others with it.
      // At the end: the default, the front, gets quadratically slower with thousands of rules.
      sheet.insertRule(`${selector} { display: none !important; }`, sheet.cssRules.length);
    } catch {
      // A selector this engine does not understand.
    }
  }
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];

  const isAdElement = (node: Node): boolean =>
    (node instanceof HTMLIFrameElement || node instanceof HTMLScriptElement) && Boolean(node.src) && matcher.isAd(node.src, location.href);
  const scrub = (root: ParentNode) => {
    for (const node of root.querySelectorAll('iframe[src], script[src]')) if (isAdElement(node)) node.remove();
  };
  scrub(document);
  new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (!(node instanceof Element)) continue;
        if (isAdElement(node)) node.remove();
        else scrub(node);
      }
    }
  }).observe(document, { childList: true, subtree: true });

  const nativeFetch = window.fetch;
  window.fetch = (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (matcher.isAd(url, location.href)) return Promise.reject(new TypeError('Failed to fetch'));
    return nativeFetch.call(window, input, init);
  };

  const nativeOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
    const target = matcher.isAd(String(url), location.href) ? 'data:,' : url;
    return (nativeOpen as (...args: unknown[]) => void).call(this, method, target, ...rest);
  };
}

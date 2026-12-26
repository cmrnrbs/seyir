// Cookie banners: press the "reject" button, and hide what cannot be refused.
// Nothing here ever presses "accept".
const REJECT_BUTTONS = [
  '#onetrust-reject-all-handler',
  '.ot-pc-refuse-all-handler',
  '#CybotCookiebotDialogBodyButtonDecline',
  '#CybotCookiebotDialogBodyLevelButtonLevelOptinDeclineAll',
  '#didomi-notice-disagree-button',
  '.qc-cmp2-summary-buttons button[mode="secondary"]',
  '.cky-btn-reject',
  '.cmplz-deny',
  '.osano-cm-denyAll',
].join(',');

const BANNERS = [
  '#onetrust-consent-sdk',
  '#CybotCookiebotDialog',
  '#CybotCookiebotDialogBodyUnderlay',
  '#didomi-host',
  '.qc-cmp2-container',
  '.cky-consent-container',
  '#cmplz-cookiebanner-container',
  '.osano-cm-window',
  '#cookie-law-info-bar',
  '#cookie-notice',
  '.cc-window.cc-banner',
  '#usercentrics-root',
];

const ENGLISH =
  /^(reject( all( cookies)?)?|decline( all)?|deny( all)?|refuse all|(only|use) necessary( cookies)?( only)?|necessary( cookies)? only|alle ablehnen|ablehnen)$/;
const TURKISH =
  /^((tümünü |hepsini )?reddet|kabul etmiyorum|(sadece|yalnızca) (gerekli|zorunlu)( çerez(ler|leri)?)?( kabul et)?|zorunlu çerezlerle devam et)$/;

export function isRejectLabel(text: string): boolean {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean || clean.length > 40) return false;
  // Turkish needs its own lower-casing (İ, I), which would garble English.
  return ENGLISH.test(clean.toLowerCase()) || TURKISH.test(clean.toLocaleLowerCase('tr'));
}

/** A "Reject" button means a cookie choice only when its surroundings say so. */
function inCookieBanner(element: Element): boolean {
  let node = element.parentElement;
  for (let depth = 0; node && node !== document.body && depth < 6; depth++, node = node.parentElement) {
    const text = node.textContent ?? '';
    if (text.length < 4000 && /cookie|çerez/i.test(text)) return true;
  }
  return false;
}

function findRejectButton(): HTMLElement | undefined {
  const known =
    document.querySelector<HTMLElement>(REJECT_BUTTONS) ??
    document.querySelector('#usercentrics-root')?.shadowRoot?.querySelector<HTMLElement>('[data-testid="uc-deny-all-button"]');
  if (known) return known;
  const candidates = document.querySelectorAll<HTMLElement>(
    'button, [role="button"], input[type="button"], input[type="submit"], a:not([href]), a[href^="#"], a[href^="javascript:"]',
  );
  return [...candidates].find(
    (candidate) =>
      isRejectLabel(candidate.textContent || (candidate as HTMLInputElement).value || '') && inCookieBanner(candidate),
  );
}

export function installConsent(): void {
  const hide = new CSSStyleSheet();
  hide.replaceSync(`${BANNERS.join(',')} { display: none !important; }`);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, hide];

  const pressed = new WeakSet<Element>();
  const handle = () => {
    const button = findRejectButton();
    if (button && !pressed.has(button)) {
      pressed.add(button);
      button.click();
    }
    // A hidden banner can leave the page unscrollable.
    if (document.querySelector(BANNERS.join(','))) {
      for (const element of [document.documentElement, document.body]) {
        if (getComputedStyle(element).overflowY === 'hidden') element.style.setProperty('overflow', 'auto', 'important');
      }
    }
  };

  handle();
  // Banners often arrive late; watch for a while, not forever.
  let timer = 0;
  const observer = new MutationObserver(() => {
    timer ||= window.setTimeout(() => {
      timer = 0;
      handle();
    }, 400);
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  setTimeout(() => observer.disconnect(), 20_000);
}

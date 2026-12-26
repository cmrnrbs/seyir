import { isChallengePage } from '../src/inject/challenge';
import { mailbox } from './mailbox';

/**
 * Cloudflare's check in place of the site: its answer names a "chlray" timing entry, or its page loads the check from
 * the site's own address. Seyir does not start there. The check is between the viewer and the site, and it does not
 * let through a page that something else has changed (WebOS-Chromium issue 11). The remote's keys and Back are the
 * browser's own there, and Seyir starts again on the page that follows.
 */
function isVerification() {
  const [navigation] = performance.getEntriesByType('navigation');
  const refused = !navigation?.responseStatus || navigation.responseStatus >= 400;
  return (refused && navigation?.serverTiming?.some(({ name }) => name === 'chlray')) || isChallengePage();
}

// The extension's isolated world has no service bridge and no access to the ordinary Seyir app.
async function start() {
  globalThis.seyirMailbox = await mailbox(false);
  await import('../src/inject/index');
}
if (!isVerification()) void start();

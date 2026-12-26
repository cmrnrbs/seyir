// Entry point of the script webOS injects into pages (webOSUserScripts/userScript.js).
// It runs after DOMContentLoaded, in the main frame only.
import base from '../../filters/base.json';
import easylist from '../../filters/easylist.json';
import { type Action, LOG_LIMIT, readBox, seal, type System, writeBox } from '../shared/handoff';
import { resolveLanguage, setLanguage, t } from '../shared/i18n';
import { pageIcon } from '../shared/icon';
import { enableKeyboard, watchTyping } from '../shared/keyboard';
import { linkIn } from '../shared/link';
import { createMatcher } from '../shared/filters';
import { ACCENTS, DEFAULTS, ENGINES } from '../shared/settings';
import { resolveInput, withoutChallengeParams } from '../shared/url';
import { enableWheelScroll } from '../shared/wheel';
import { installAdblock } from './adblock';
import { openInTvBrowser, takeBridge } from './bridge';
import { addressToHandOver, challengeState, retryChallenge } from './challenge';
import { installConsent } from './consent';
import { go, goHome } from './navigate';
import { installPopupGuard } from './popup-guard';
import { installRemote } from './remote';
import { type Choice, createToolbar } from './toolbar';
import { button, createUi } from './ui';
import { findMediaUrls, findPlayerFrames, hasSource, isSubstantial, looksLikePlayer, shortName, usableVideos } from './video/detect';
import { createPlayer } from './video/player';

// Kept in the site's own storage, so the choice is per site.
const BLOCKING_KEY = 'tvb:blocking';
// Added to an embedded player's address when the play button opens it, so that page knows why it was
// opened and takes its video as soon as it plays. A fragment never reaches the site.
const OWN_PAGE = '#tvb-play';

function readBlocking(): boolean {
  try {
    return localStorage.getItem(BLOCKING_KEY) !== 'off';
  } catch {
    return true;
  }
}

/**
 * Tells the start screen about this page, sealed so that no site can read what another one
 * visited (shared/handoff.ts). Nothing happens where there is no start screen to tell.
 */
async function reportVisit(system: System, action?: Action): Promise<boolean> {
  try {
    const box = readBox(system);
    if (!box.key) return false;
    const url = addressToHandOver();
    const icon = pageIcon();
    const sealed = await seal(box.key, { url, title: document.title, at: Date.now(), ...(icon ? { icon } : {}) }, action);
    // Read again: another report may have landed while this one was being sealed.
    const now = readBox(system);
    writeBox(system, { ...now, key: now.key ?? box.key, log: [...now.log, sealed].slice(-LOG_LIMIT) });
    return true;
  } catch {
    // No secure context (a page on plain http), or a box that was damaged.
    return false;
  }
}

function start(system: System | null): void {
  // Heavy pages overflow the default buffer, and stream addresses would be lost.
  performance.setResourceTimingBufferSize(2000);
  enableKeyboard();
  watchTyping();
  const matcher = createMatcher(base, easylist);
  // The menu follows the theme and colour chosen on the start screen, which leaves them in the launch
  // parameters (shared/handoff.ts). Everything else the start screen keeps stays there.
  const settings = { ...DEFAULTS, ...(system ? readBox(system).look : null) };
  setLanguage(resolveLanguage(settings.language));
  // A verification page may precede the player. Leave its URL alone until the player actually arrives.
  const challenge = challengeState();
  const fromEmbed = challenge === 'none' && location.hash === OWN_PAGE;
  if (fromEmbed) history.replaceState(history.state, '', location.href.slice(0, -OWN_PAGE.length));
  // The viewer's switch for this site, then what they chose for all sites.
  const blocking = readBlocking();
  const ui = createUi(settings);
  // The player's own page is only where our controls could reach the video: closing them there leads back to the
  // page the viewer came from, and not to the site's player filling the screen.
  const player = createPlayer(ui, () => {
    if (fromEmbed) history.back();
  });
  if (blocking) {
    installPopupGuard(ui, matcher);
    // Keep cross-site redirect protection, but don't wrap fetch/XHR or click anything on the check.
    if (challenge === 'none') {
      installAdblock(matcher);
      installConsent();
    }
  }
  // A link sent while this page is up. webOS announces it with an ordinary event,
  // which a page could fake; it would gain a redirect past our guard, nothing more.
  document.addEventListener('webOSRelaunch', (event) => {
    const url = linkIn((event as CustomEvent).detail);
    if (url) go(withoutChallengeParams(url));
  });

  // The player's own page is where our controls can reach its video.
  const openPlayerPage = (frame: HTMLIFrameElement) => go(frame.src.split('#')[0] + OWN_PAGE);

  const videoChoices = (): Choice[] => {
    if (challenge !== 'none') return [];
    const videos = usableVideos();
    const frames = findPlayerFrames(matcher);
    return [
      ...videos.map((video, index) => ({
        label: videos.length > 1 ? t('video.openInTvN', { number: index + 1 }) : t('video.openInTv'),
        icon: 'video' as const,
        run: () => {
          toolbar.close();
          player.enter(video);
        },
      })),
      ...frames.flatMap((frame) => {
        const { host } = new URL(frame.src);
        return [
          {
            label: t('video.fillFrame', { host }),
            icon: 'video' as const,
            run: () => {
              toolbar.close();
              player.enterFrame(frame);
            },
          },
          // Gets our own controls where the player allows it; many do not.
          { label: t('video.ownPage', { host }), icon: 'window' as const, run: () => openPlayerPage(frame) },
        ];
      }),
      ...findMediaUrls(matcher).map((url) => ({
        label: `Adresi oynat: ${shortName(url)}`,
        icon: 'link' as const,
        run: () => {
          toolbar.close();
          const video = document.createElement('video');
          video.src = url;
          document.documentElement.append(video);
          player.enter(video, true);
        },
      })),
    ];
  };

  // For the sites that will not open here (see challenge.ts): the TV's own browser takes the page.
  const openElsewhere = async () => {
    toolbar.close();
    if (!(await openInTvBrowser(addressToHandOver()))) ui.toast(t('tv.failed'));
  };
  // Asks of the start screen what the menu offers: this page among its sites, or the History screen.
  const addToHome = async () => {
    toolbar.close();
    ui.toast(t(system && (await reportVisit(system, 'add')) ? 'menu.addedToHome' : 'menu.cannotAdd'));
  };
  const showHistory = async () => {
    toolbar.close();
    // The request has to be written before this page goes; without a start screen to ask, going home is all there is.
    if (system) await reportVisit(system, 'history');
    goHome();
  };
  const reload = challenge === 'none' ? () => location.reload() : retryChallenge;
  const toolbar = createToolbar({
    ui,
    blocking,
    onHome: goHome,
    onReload: reload,
    onOpen(address) {
      const url = resolveInput(address, ENGINES[settings.search].url);
      if (url) go(withoutChallengeParams(url));
    },
    onToggleBlocking() {
      try {
        localStorage.setItem(BLOCKING_KEY, blocking ? 'off' : 'on');
      } catch {
        return ui.toast(t('menu.cannotSave'));
      }
      reload();
    },
    onOpenElsewhere: openElsewhere,
    onAddToHome: addToHome,
    onHistory: showHistory,
    videoChoices,
  });
  // A play button on the right edge while there is something to play.
  const playPage = () => {
    const video = usableVideos().find((candidate) => isSubstantial(candidate) && hasSource(candidate));
    const frames = findPlayerFrames(matcher).filter(looksLikePlayer);
    if (video && !frames.length) return player.enter(video);
    // Our controls cannot reach into an embedded player, so go to the page it lives on. The menu still
    // offers to fill the screen with it where it is, for the players that refuse to open on their own.
    if (!video && frames.length === 1) return openPlayerPage(frames[0]!);
    const choices = videoChoices();
    if (choices.length === 1) choices[0]!.run();
    else toolbar.openVideos();
  };
  const fab = button('', playPage, 'play');
  fab.className = 'fab';
  fab.setAttribute('aria-label', t('video.button'));
  fab.hidden = true;
  ui.root.append(fab);

  enableWheelScroll();
  installRemote({
    ui,
    toolbar,
    player,
    nativeActivation: challenge !== 'none',
    accent: ACCENTS[settings.accent].from,
    playVideo() {
      if (!fab.getClientRects().length) return false;
      playPage();
      return true;
    },
  });

  if (challenge !== 'none') {
    if (challenge === 'repeated') {
      // The site may still finish the check and reload on its own. Leave that navigation intact.
      ui.offerRetry(t('tv.challenge'), { label: t('tv.retry'), run: retryChallenge });
    }
    // No video scanning, autoplay, or history entries until the destination loads.
    return;
  }

  // Offer the TV player once, when a video worth watching starts.
  let offered = false;
  const offer = (video: HTMLVideoElement) => {
    if (offered || player.active() || toolbar.isOpen() || !isSubstantial(video)) return;
    offered = true;
    if (fromEmbed) return player.enter(video);
    ui.toast(t('video.found'), { label: t('video.openInTv'), run: () => player.enter(video) }, true);
  };
  if (fromEmbed) {
    const back = { label: t('video.goBack'), run: () => history.back() };
    ui.toast(t('video.pressPlay'), back);
    // The viewer chose this video by pressing our play button, so start it where it is ready (the TV
    // lets a page do that). A player that loads its stream only when its own button is pressed, or
    // refuses, is left to the viewer's press of that button, which the hint above asks for.
    let looks = 0;
    const starter = window.setInterval(() => {
      const video = usableVideos().find((candidate) => isSubstantial(candidate) && hasSource(candidate));
      if (video && video.paused) video.play().catch(() => {});
      if (video || ++looks >= 30 || offered) clearInterval(starter);
    }, 500);
    // A player that will not open on its own page shows an error or stays empty.
    window.setTimeout(() => {
      if (!offered) ui.toast(t('video.notOpened'), back);
    }, 15_000);
  }

  const refresh = () => {
    ui.attach();
    // While the player is up, its own video must not be counted again.
    if (player.active()) return;
    toolbar.setVideoCount(usableVideos().length + findPlayerFrames(matcher).length + findMediaUrls(matcher).length);
    fab.hidden = !(usableVideos().some(hasSource) || findPlayerFrames(matcher).some(looksLikePlayer) || findMediaUrls(matcher).length);
  };
  document.addEventListener(
    'playing',
    (event) => {
      if (!(event.target instanceof HTMLVideoElement)) return;
      offer(event.target);
      refresh();
    },
    true,
  );
  for (const video of document.querySelectorAll('video')) if (!video.paused) offer(video);
  refresh();
  setInterval(refresh, 2000);

  // The history: this page now, once more when its title has settled, and each address of a page
  // that changes its own.
  if (system && !fromEmbed) {
    let reported = '';
    const report = () => {
      // Kept nowhere while the viewer has the history off, not even sealed until the start screen drops it.
      if (readBox(system).look?.recordHistory === false) return;
      const state = `${location.href}\n${document.title}`;
      if (state === reported) return;
      reported = state;
      void reportVisit(system);
    };
    report();
    window.setTimeout(report, 4000);
    (window as any).navigation?.addEventListener('currententrychange', () => window.setTimeout(report, 1200));
  }
}

const flags = window as Window & { __tvBrowser?: boolean };
if (window.top === window && location.protocol.startsWith('http') && !flags.__tvBrowser) {
  flags.__tvBrowser = true;
  start(takeBridge());
  document.documentElement.dataset.tvBrowser = 'injected';
}

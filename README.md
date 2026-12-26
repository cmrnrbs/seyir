# Seyir

A web browser for LG webOS TVs, made for the sofa: everything works with the arrow keys, OK and Back, and with the
Magic Remote pointer. It blocks ads, pop-ups and cookie banners, and plays the video of a page in a TV player. It
brings its own Chromium 151 and needs no root.

![Start screen](docs/screenshots/start.png)

| The menu on a page | The TV player |
|---|---|
| ![Menu](docs/screenshots/menu.png) | ![Player](docs/screenshots/player.png) |

## Read this first

**Do not sign in to important accounts or enter payment details in it.** The TV's system lacks what Chromium's sandbox
needs, so the browser runs without its sandbox, and sites share a process. A malicious site that exploits a browser bug
could read your logins and cookies for other sites. Seyir saves no passwords for this reason. webOS's own confinement of
apps still applies.

It has been tried on **one TV**, an LG OLED C6 (webOS 26). It is meant for webOS 24 and later. Reports from other models are
welcome.

## Features

- **Start screen** with your own sites, open tabs, recent pages, an address and search box, History and Settings.
- **Blocking** of ads, pop-ups and redirects, and cookie banners, on every site. One switch in the menu turns it off for
  the site you are on.
- **Menu on sites**: hold **OK**, or move the pointer to the top edge. Back, forward, reload, home, address bar, videos,
  tabs, history.
- **TV player**: a video on a page plays full screen with controls made for the remote (play, skip, a line to press or
  drag on, subtitles). The video stays in its page, so the site's own streaming keeps working.
- **History** grouped by day. Remove one page or a time range, or switch recording off.
- **Looks**: dark and light themes, accent colours, each site's own icon.
- **Languages**: English, Turkish, German, French, Spanish and Russian, or the language of the TV.

## Install

With the [Homebrew Channel](https://github.com/webosbrew/webos-homebrew-channel) on the TV (it needs no root):
**Settings > Add repository**, then

```
https://raw.githubusercontent.com/cmrnrbs/seyir/main/webosbrew/apps.json
```

Or from a computer, with the TV in [Developer Mode](https://webostv.developer.lge.com/develop/getting-started/developer-mode-app)
and set up in LG's command-line tools: download the `.ipk` of the [latest release](https://github.com/cmrnrbs/seyir/releases/latest) and run

```bash
npx -p @webos-tools/cli ares-install -d tv io.github.cmrnrbs.seyir_<version>_arm.ipk
```

Developer Mode ends after some time unless you press **EXTEND** in LG's app. The apps installed with it go away then.

## Limits

- Requests to about 51,000 known ad servers are stopped before they leave the TV, and the empty boxes are hidden. What a site
  sends from its own address gets through, so a desktop ad blocker does more. If a site does not work, turn the blocking off for it
  in the menu.
- No DRM: Netflix, Prime Video and similar sites do not play.
- The browser says what it is. A site can still ask for a check that you are not a robot, or refuse a TV.
- When you move a film with Seyir's player, the picture is covered for a moment. [chromium/README.md](chromium/README.md)
  says why.
- Clearing the history in Seyir does not clear cookies.

## Build and test

Node.js 20+, Python 3.10+, `ar` and `curl`.

```bash
npm install
npx playwright install chromium   # once, for the tests
python3 chromium/package.py       # downloads the engine once and writes dist/seyir-chromium/*.ipk
npm run typecheck
npm test
npm run test:e2e
```

The tests of the app itself are listed in [chromium/README.md](chromium/README.md). They run in a desktop Chromium and
cannot replace trying it on a TV.

## How it works

`src/home` is the start screen and `src/inject` is the script on sites: menu, blocking and player. They were written for a
plain web app on webOS's own engine, which can still be built (`npm run package`). `chromium/` adapts them into a browser
extension and packs it with [WebOS-Chromium](https://github.com/sarahahzub/WebOS-Chromium), a Chromium for webOS TVs by
sarahahzub. That project did the hard part: the engine, the hardware video and the keyboard.

`src/shared/account` holds an optional account that keeps several devices the same. This app does not use it.

## Privacy

Seyir collects nothing about you. What stays on the TV, what goes to the internet and what sites can see is in
[PRIVACY.md](PRIVACY.md).

## Made with AI

The code was written with coding agents, mainly Claude Code (Anthropic), under the author's direction, and tried by the
author on a real TV. The author is responsible for it.

## Licences

Seyir is [MIT](LICENSE), (c) 2026 Cemre Onur Baş. The engine is not part of this repository. The package carries its licences
in `licenses/`: BSD 3-Clause for WebOS-Chromium, and the credits of Chromium and its libraries. The blocking rules come from
[EasyList](https://easylist.to/) and keep their own licence, see [app/THIRD-PARTY.txt](app/THIRD-PARTY.txt).

Seyir is not made or endorsed by LG, Google or the authors of WebOS-Chromium.

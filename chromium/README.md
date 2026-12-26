# Seyir for LG webOS TV, with its own Chromium

This is the Seyir that is published. Its application ID is `io.github.cmrnrbs.seyir`; up to 0.1.8 it was called Seyir
Chromium, `com.cemreonur.seyirchromium`. The web app on webOS's own engine, its storage, `dist/app` and its IPK are separate.
All generated files for this version live under `dist/seyir-chromium`.

**Not for passwords or payments.** The [upstream port](https://github.com/sarahahzub/WebOS-Chromium#known-limitations)
runs without Chromium's process sandbox and shares a renderer between sites. The webOS app jail
still applies. Never enter passwords or payment information; the settings say so as well. This profile has its own Chromium history and cookies. Clearing Seyir
history does not wipe Chromium's cookies and cache. Chromium's own lists of visited pages, which nobody sees in Seyir, are
erased at each start (`FORGET` in `package.py`).

## Run in LG webOS TV Simulator on Apple Silicon

LG's [Simulator supports web apps only](https://webostv.developer.lge.com/develop/tools/simulator-introduction).
The simulator runs a small local web app that shows the viewport of Chrome for Testing
151.0.7922.138 on the Mac. That process loads the same Seyir extension as the TV package.
The LG window sends pointer, keyboard and remote input back to this browser. It uses a
temporary profile with Chromium sandboxing enabled. The window shows the tab in
front and the bridge carries 1280 × 720 video frames without sound. This setup cannot establish how
the native ARM port, the TV decoder or a site's verification service will behave on the TV.

Use Node.js 20+ with project dependencies and Playwright's Chromium and video recorder
installed. Tested with webOS TV 26 Simulator 1.5.0. Set `WEBOS_SIMULATOR` to the full path
of its Mac .app if installed outside Desktop, Downloads or Applications.

```sh
npm run simulator:chromium:setup
npm run test:simulator:chromium
npm run simulator:chromium
```

Setup downloads the pinned Apple Silicon archive from Google's Chrome for Testing storage
and checks SHA-256 before extraction. This test build did not pass strict macOS code
signature verification. Use trusted test material only and keep system security settings
enabled. On first launch the build also records a short silent WebM using Playwright.

Click the LG app once to give it focus. Choose **Deneme filmi** and **Filmi aç**.
The loopback site sets an HttpOnly test cookie, follows a 302 redirect and checks the cookie
on the video request. Use OK for play/pause, left/right to seek and Back to exit the player. Use the Mac keyboard to type
in the address bar. Close the simulator or press Ctrl+C in the terminal to stop both
processes. Each launch starts with empty history and cookies.

Both local servers bind only to 127.0.0.1. The input and frame endpoints use a random
per-launch URL. Playwright uses the local Chromium debugging protocol for the bridge.
Only the automated check also enables an ephemeral debugging port on the LG simulator.
It drives LG's separate on-screen remote and app window, restricts page requests to the
local demo and saves the decoded LG frames `seyir-home.jpg`, `seyir-film.jpg` and
`seyir-player.jpg` under `dist/seyir-chromium/simulator/`. The check uses the remote layout
of Simulator 1.5.0. These commands never install or launch anything on a TV.

## Desktop test and TV package

Run from the repository root with Node.js 20+, the project's npm dependencies, Python 3.10+,
`ar`, `curl` and a POSIX shell. Install Playwright's Chromium locally for the desktop test.

```sh
node chromium/test.mjs
node chromium/check-page.test.mjs
node chromium/tabs.test.mjs
node chromium/keyboard.test.mjs
node chromium/upgrade.test.mjs
node chromium/film.test.mjs
node chromium/playback.test.mjs
node chromium/requests.test.mjs
node chromium/history.test.mjs
python3 chromium/language_test.py
python3 chromium/package.py
node_modules/.bin/ares-install -d tv dist/seyir-chromium/io.github.cmrnrbs.seyir_0.2.1_arm.ipk
node_modules/.bin/ares-launch -d tv io.github.cmrnrbs.seyir
```

Each test builds the extension first. To run them side by side, build once with `node chromium/build.mjs`
and set `SEYIR_BUILT=1` for the tests.

The desktop test uses a disposable Chromium profile and a loopback page. It exercises the
home screen, favourites across a reload, Enter, the content script, the toolbar and history.
The local video element plays generated silence to test full-screen mode, seek and pause.
This does not test the hardware decoder or streaming on the TV.
An accepted launch request alone does not verify that the screen rendered.

For a standalone check of the TV's decoder, launch with `-p '{"demo":true}'`. This plays a
packaged file and requires no connection to the development computer.

### Optional LAN playback check on the TV

The optional test generates a short, silent WebM of a running counter using a disposable
desktop page. Run the following commands at the repository root, substituting the LAN IPv4
addresses of the computer and TV respectively.

```sh
node chromium/sample.mjs
node chromium/tv-test.mjs <computer-ip> <tv-ip>
```

Open the printed HTTP address in Seyir on the TV. Use the floating play control,
then press OK to pause. The temporary server accepts only the specified TV address, serves
only the test page and clip, and records a fixed set of event names in the terminal.
`menu` means the page script mounted, `player` means Seyir opened its player,
`frames` means the media clock and frame count advanced, and `paused` indicates a pause.
Check the picture and remote response on the TV as well. Stop with Ctrl+C when done.
The server automatically stops accepting requests after ten minutes.

## Verification pages (Cloudflare)

Two things keep a site from asking again and again, both found in
[WebOS-Chromium issue 11](https://github.com/sarahahzub/WebOS-Chromium/issues/11), where a viewer got
a site through on an LG GX:

- The check's frame has a process of its own, as in desktop Chromium (`--isolate-origins` in the launcher).
  `package.py` refuses to build without it.
- Nothing changes the check's page. `content.js` does not start Seyir there: no menu, no styles, no key handling and
  nothing in the site's storage. Seyir is back on the page that follows. Until 0.1.1 it did run there.

The browser says what it is, Chromium 151 on Linux, and the viewer completes the check. `check-page.test.mjs` tries the
second point on a stand-in page on this computer. On our TV a site that uses the check opened without showing it, so
passing one has not been seen there. A player embedded from another
site that is itself behind Cloudflare may still refuse to load now and then
([issue 15](https://github.com/sarahahzub/WebOS-Chromium/issues/15)).

## Full screen, Back and tabs

The launcher passes `--kiosk`. It keeps Chromium's own controls off the picture: the button that offers to leave full
screen when the pointer goes to the top, and the bar about `--no-sandbox`. The settings carry that warning instead.

The TV's Chromium turns the remote's Back into Escape, so the build maps Seyir's Back key to it. What Seyir has no use
for goes to the page and then to the browser, which goes back or asks before it closes the app.

Tabs are Chromium's own (`worker.js`). **Sekmeler** in the menu opens a start screen in a new tab, with the open tabs on
it; the page stays as it is. **Ana sayfa** and **Geçmiş** open it over the page in the same way. Back from a site that the
start screen opened does so too, so the site stays among the open tabs; Back once more is the browser's, which asks
before it closes the app. The start screen asks the browser for the list. A site's page gets only their number,
because it can read what is drawn on it. A tab in the background is muted and its videos are paused when the viewer goes to another tab (`every-frame.js`; not
when an ad comes in front for a moment, which stopped every film in 0.1.4), and of more than three pages the oldest are unloaded until they are opened again. A window that a page opens
for another site is closed and offered in a message, as in the main app; one for the same site becomes a tab.

Requests to ad servers are stopped by the browser itself (`requests.js`, `declarativeNetRequest`), also in the frames of
embedded players. `build.mjs` turns the bundled list into rules (`ads.json`). They go into the profile as dynamic rules: for
static ones Chromium writes an index into the extension's folder, which is read-only on the TV. The menu's switch adds an
exception for the site. Hosts that EasyList only lists for windows are not stopped, and neither is Google's ad player for
films (IMA), which a site's own player waits for; the ads it asks for are.

Chromium keeps running the worker it has seen under a name, also after an update has replaced the file: 0.1.3 went on
with the worker of 0.1.2, which knew no tabs. `build.mjs` puts a hash of the worker in its name.

## Language

The engine has English menus only and tells everyone "en-US". `package.py` has the launcher ask LG's settings service for
the language of the TV's menus and hands it to Chromium (`--accept-lang`). "Automatic" in Seyir follows it, and sites see
it as well. Without an answer the TV's country decides. What came of it is in `/tmp/<app id>/language.txt` on the TV.

## Moving a film

After a move the browser hands the TV's decoder everything from the last complete picture before the new spot, and the TV
shows all of it: the film raced to where it was moved. `playback.js` covers the picture and turns the sound off until
the TV must be through, and only then lets the film go on. The TV does not tell when that is; it is worked out from the
number of pictures. This is for Seyir's player, not for the sites' own ones.

## The TV's keyboard

The browser opens LG's keyboard itself for OK on a focused text box. After a press of the pointer it waits for the page
to ask, and it is not told when the viewer closes the keyboard with Back. `keyboard.js` says how the page makes up for
both. It replaces `src/shared/keyboard.ts` in this build. The keyboard itself can only be tried on the TV.

One thing a page cannot make up for: the browser counted the OK that opened the keyboard, and took the next one in the
same page for Enter, also after the box was left and reached again. `package.py` (`engine`) changes that single branch
in `browser/chrome`, two bytes, and stops if the code around it is not what it expects. All other engine files are
upstream's own.

## Runtime and licenses

`package.py` downloads the ARM IPK from [WebOS-Chromium v1.1.38](https://github.com/sarahahzub/WebOS-Chromium/releases/tag/v1.1.38)
and checks the pinned SHA-256 before reading it. The binary, hardware video launcher, libraries
and upstream licenses come from that release. The package retains Chromium's credits and
the original port's BSD license under `licenses/`. The hash checks that the expected artifact
was downloaded. It does not constitute a security audit of the binary.

The launch script uses the new application's own profile and opens the bundled Seyir extension.
It omits the vendor extension, legacy profile migration, native messaging host, optional sign-in
keys and arbitrary browser flags files. Recheck the pinned launcher sections when upgrading.
No debugger or external browser is started.

`build.mjs` adapts the existing home and page scripts in memory. It checks each replacement
against the source. The Manifest V3 content script runs only in the main frame, in its own
JavaScript world. Its DOM controls and video player can operate on a page, but its changes to
JavaScript functions such as fetch or window.open cannot intercept the page's own calls.
The extension uses its private storage for the existing sealed visit format. Local favourites
and settings start fresh. Phone relaunch and account sync are not integrated in this version.

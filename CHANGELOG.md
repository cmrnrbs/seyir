# Changelog

## Seyir with its own Chromium

### 0.2.1 (26 December 2026)

Found while going through the code before the application to the Homebrew Channel.

- Requests to known ad servers are stopped before they leave the TV, also inside embedded players. Until now ad scripts were
  taken off the page only after they had run. EasyList's exceptions are followed, and the switch in the menu turns this off for a
  site as well. New permission: `declarativeNetRequest`. The extension does not see the requests.
- While **Keep history** is off, pages leave no note at all. Until now a sealed one waited for the start screen, which dropped it.
- A site's own invisible layer, there to close a menu with a press beside it, is no longer taken for an ad.
- Pages of two people on a shared host, such as `a.github.io` and `b.github.io`, count as two sites for the redirect guard.

### 0.2.0 (26 December 2026)

The first version meant for everyone. Its application ID is `io.github.cmrnrbs.seyir`; earlier test versions had others.

- A start screen with your own sites, open tabs, recent pages, search, History and Settings, in six languages.
- Blocking of ads, pop-ups and cookie banners on every site, switchable per site from the menu.
- A menu on every page (hold OK, or move the pointer to the top edge) and a TV player for the videos on pages.
- Its own Chromium 151 instead of the TV's engine.
- Tabs: open pages are listed on the start screen, Back from a site leaves it open there.
- The film can be moved by pressing or dragging on the player's line. The picture is covered until the TV is there.
- **More** in the menu closes with a press beside it or on the button again.
- "Automatic" takes the language of the TV's menus.
- The engine's own lists of visited pages are erased at each start, so that Seyir's history is the only one.

# Privacy

This is the policy of Seyir for LG webOS TVs, the app `io.github.cmrnrbs.seyir`. The app shows it too, under Settings, Privacy.
Last changed on 26 December 2026.

Seyir has no server of its own, no advertising, no analytics and no crash reporting, and sells no data about you. Below
is what stays on the TV, what goes to the internet and what the sites you open can see.

## What stays on the TV

- The sites on your start screen and your settings.
- The pages you visited (300 at most), if **Keep history** is on. You can switch it off, remove single pages, or clear a
  time range under History.
- Cookies and other data of the sites, and a cache with parts of the pages, as in any browser. Clearing the history does not
  remove them.
- The addresses of the sites where you switched the blocking off, until you switch it on again there.
- The language of the TV's menus and the TV's country, which the browser asks webOS for.

The browser engine keeps lists of visited pages of its own while the app is open, also when **Keep history** is off.
They are erased each time Seyir starts. While **Keep history** is on, each page you open leaves an encrypted note in the
app's own storage, which sites cannot read, until the start screen adds it to the history. While it is off, there is no note.

Removing the app from the TV removes all of the above. Seyir saves no passwords.

## What goes to the internet

- The pages you open are asked from their sites.
- The icons of the sites on your start screen and in your history come from each site itself, also for a site you added
  without opening it yet. No icon service is used.
- What you type in the address box goes to the search engine you picked in Settings (Google, DuckDuckGo, Bing or Yandex)
  when it is not an address, under that engine's own privacy policy. It is sent when you press OK, not while you type.
- The engine is Chromium. The version Seyir uses, WebOS-Chromium, has most of Chromium's own requests to Google switched off.
  Some can remain, for example when a site uses push messages. We have not measured them.
- If you installed Seyir through the Homebrew Channel, that app asks the repository you added it
  from for updates and downloads them from GitHub, under their policies.

## What sites can see

As in any browser, sites see your IP address, the browser's identity and its languages. They can also tell the theme and colour
you chose, because Seyir's menu is drawn in their page, and how many other tabs are open, but not which.

**Passwords and payments.** The TV's system lacks what Chromium's sandbox needs, so the browser runs without it, and sites
share a process. A hostile site that uses a flaw in the browser could read your logins and cookies of other sites. Do not
sign in to important accounts here, do not enter payment details, and do not open sites you do not trust.

## Blocking

Ads, pop-ups and cookie banners are blocked on the TV by rules built into the app (a part of
[EasyList](https://easylist.to/)). Nothing is downloaded to update them, and what is blocked is not reported anywhere. The browser itself stops requests to
known ad servers before they leave the TV; Seyir does not see the requests.

## Contact

Questions about this policy: open an issue at <https://github.com/cmrnrbs/seyir>. Please report security problems privately, under
**Security**, **Report a vulnerability**.

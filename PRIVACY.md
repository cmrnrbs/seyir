# Privacy

Seyir does not sell or analyse any data about you. It has no analytics, no crash reporting and no server of
its own. Below is what stays on your devices, what goes to the internet and what the sites you open can see.

## What the app keeps on your TV

Without an account, everything below stays on the TV, in the app's own storage, until you clear it:

- the sites on your start screen, and the settings you chose (theme, colour, language, search engine);
- the pages you visited, if **Save history** is on (Settings, Privacy). You can switch it off, remove
  single pages, or clear a time range in the History screens;
- the address of the icon each site names for itself, so that the start screen and History can show it
  next to the site.

## What the app asks the network for

- The pages you open, from the sites you choose, like any browser.
- The icons of the sites on your start screen and in your history, each from that same site: the one it
  named when you visited it, or else its usual icon addresses (`/apple-touch-icon.png`, `/favicon.ico`).
  This also reaches a site you added without opening it yet and, with an account, one that was added or
  visited on your other device. No third-party icon or lookup service is used, so no company sees which
  sites you open. The phone app does the same.
- A search, when you type words in the address box, goes to the search engine you picked in Settings
  (Google, DuckDuckGo, Bing or Yandex), under that engine's own privacy policy.

## What sites can and cannot see

The menu and the blocking run inside the page you are on. To tell the start screen which pages you
opened, a page hands over a sealed message that only the start screen can open. A hostile page could still
erase these messages or, by replacing the key, read those of the pages you open after it. Seyir itself gives
sites only your theme, colour and language (so the menu can match). Pages on plain `http` are not recorded.

**Details of your TV.** webOS gives the service bridge it gives apps to the pages opened in an app as well.
A site, or an advert in it, can read the TV model, the software version, network and Wi-Fi details, TV
settings and the device's unique identifier this way. Seyir takes the bridge away from pages, but cannot do
so in every case. Do not open sites you do not trust. On a rooted TV where the Homebrew Channel service can
be reached, Seyir opens no sites at all, to protect the TV.

The TV app shows this policy too, under Settings, Privacy.

## The phone app

The phone app and the account are not published yet. The phone app is a web browser and a remote for the TV.
It keeps on the phone:

- the TV's address and the key the TV gave when you allowed the phone (in the phone's secure store);
- the pages you visited in its browser (the last 300, with their titles), which you can clear;
- the sites on its home screen, your settings, and the sites where you switched blocking off;
- the cookies and site data that sites store, as in any browser. Clearing the history does not remove them;
  deleting the app does.

Its browser asks sites for the pages you open. Words typed in the address box are searched with the engine you
picked, under that engine's own privacy policy. When you press **Show on TV**, the address of that page goes to your TV over
your home network, and nothing else of the page does. The clipboard is read only when you press the button
that opens the address on it.

When you press the search button it knocks on the TV control port of the addresses of the network your
phone is on (that subnet only), so press it on your home network.
The connection to the TV is not encrypted, so someone on your Wi-Fi who can watch its traffic could read it.

## The account (optional)

An account keeps the home screen, the look and the history the same on your phone and your TV. It is made in
the phone app with an email address and a password, and uses Google's Firebase (Authentication and Firestore)
in the project of the app's author.

- **What is stored there:** your email address, what Google's sign-in service keeps about an account (a
  scrambled form of the password, when it was made and last used), and one record with your settings (theme,
  colour, language, search engine, whether recent pages are shown), your home screen sites and your history
  (addresses, titles, icon addresses, times, whether a page was opened on the phone or the TV) and marks of
  what you removed.
- **Encryption:** the record is encrypted on your device with a key made from your password, so what is stored
  cannot be read without the password. The password itself goes to Google's sign-in service when you sign in,
  as with any email sign-in.
- **On your devices:** a device that is signed in keeps a sign-in token and the encryption key, not the
  password: the phone in its secure store, the TV in the app's own storage, where anyone who has the TV's
  developer access could read it.
- **Signing out** removes the history from that device; it stays in the account.
- **Deleting the account** (phone app, Account) removes the record and the sign-in for good. What is on your
  devices stays.
- What Google does with the data it holds is covered by the
  [Firebase privacy and security terms](https://firebase.google.com/support/privacy).

## Blocking

Ads, pop-ups and cookie banners are blocked by rules built into the app (a subset of
[EasyList](https://easylist.to/)). Nothing is downloaded to update them and nothing about what is
blocked is reported anywhere.

## Contact

Questions about this policy, or a security problem to report: <https://github.com/cmrnrbs/seyir>.

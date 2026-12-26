// The account, against the stand-in server: two devices signed into it, each with its own storage.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error a plain script
import { startFakeAccount } from '../../tools/fake-account.mjs';
import { createAccount, type Session, type SessionStore } from '../../src/shared/account/account';
import { accountConfig } from '../../src/shared/account/config';
import { createDevice } from '../../src/shared/account/device';
import { join, merge, parseData, same } from '../../src/shared/account/model';
import { webVault } from '../../src/shared/account/webcrypto';

let server: any;
let documents: Map<string, { data: string }>;
let url = '';

beforeAll(async () => {
  const fake = await startFakeAccount();
  server = fake.server;
  documents = fake.documents;
  url = `http://127.0.0.1:${fake.port}`;
});
afterAll(() => server.close());

function memory() {
  const map = new Map<string, string>();
  return { map, getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => void map.set(key, value) };
}

let clock = 1_000_000;
const now = () => (clock += 10);

function gadget(kind: 'tv' | 'phone') {
  const storage = memory();
  let saved: Session | null = null;
  const store: SessionStore = { load: async () => saved, save: async (session) => void (saved = { ...session }), clear: async () => void (saved = null) };
  const device = createDevice(storage, kind, now);
  let changes = 0;
  const make = () => createAccount({ config: accountConfig(url)!, vault: webVault, device, store, now, onData: () => changes++ });
  return { storage, device, store, account: make(), again: make, saved: () => saved, changes: () => changes };
}

const visit = (url: string, title = '') => ({ url, title, at: now() });
const urls = (list: { url: string }[]) => list.map((item) => item.url);
let count = 0;
const someone = () => ({ email: `viewer${++count}@example.com`, password: 'test-password-1' });

describe('two devices of one account', () => {
  it('give the TV the phone’s look and home screen, and both the same history', async () => {
    const who = someone();
    const phone = gadget('phone');
    const tv = gadget('tv');
    phone.device.saveSettings({ theme: 'light', accent: 'sunset' });
    phone.device.sites.add('https://phone.example/', 'Phone site');
    phone.device.history.add([visit('https://a.example/', 'A')]);
    // The TV has a site, a history and a choice of its own from before.
    tv.device.saveSettings({ theme: 'dark', accent: 'ocean', startPage: 'https://start.example/', recordHistory: false });
    tv.device.sites.add('https://tv.example/', 'TV site');
    tv.device.history.add([visit('https://b.example/', 'B')]);

    expect(await phone.account.signUp(who.email, who.password)).toBe(true);
    expect(await tv.account.signIn(who.email, who.password)).toBe(true);

    expect(tv.device.settings()).toMatchObject({ theme: 'light', accent: 'sunset', startPage: 'https://start.example/', recordHistory: false });
    expect(urls(tv.device.sites.all())).toEqual(['https://phone.example/', 'https://tv.example/']);
    expect(urls(tv.device.history.all())).toEqual(['https://b.example/', 'https://a.example/']);
    expect(tv.device.history.all().map((item) => item.from)).toEqual(['tv', 'phone']);
    expect(tv.changes()).toBeGreaterThan(0);

    await phone.account.sync();
    expect(phone.device.settings()).toMatchObject({ theme: 'light', accent: 'sunset' });
    expect(urls(phone.device.sites.all())).toEqual(['https://phone.example/', 'https://tv.example/']);
    expect(urls(phone.device.history.all())).toEqual(['https://b.example/', 'https://a.example/']);
  });

  it('pass on later changes, and do not bring back what was removed or cleared', async () => {
    const who = someone();
    const phone = gadget('phone');
    const tv = gadget('tv');
    phone.device.history.add([visit('https://a.example/'), visit('https://b.example/')]);
    await phone.account.signUp(who.email, who.password);
    await tv.account.signIn(who.email, who.password);

    tv.device.saveSettings({ accent: 'emerald' });
    tv.device.history.remove('https://a.example/');
    await tv.account.sync();
    await phone.account.sync();
    expect(phone.device.settings().accent).toBe('emerald');
    expect(urls(phone.device.history.all())).toEqual(['https://b.example/']);

    phone.device.history.clear();
    phone.device.sites.add('https://new.example/');
    await phone.account.sync();
    await tv.account.sync();
    expect(tv.device.history.all()).toEqual([]);
    expect(urls(tv.device.sites.all())).toEqual(['https://new.example/']);
    // A page visited again after it was removed is kept.
    tv.device.history.add([visit('https://a.example/')]);
    await tv.account.sync();
    await phone.account.sync();
    expect(urls(phone.device.history.all())).toEqual(['https://a.example/']);
  });

  it('share the icon one of them came across, and do not lose it at the next sync', async () => {
    const who = someone();
    const phone = gadget('phone');
    const tv = gadget('tv');
    phone.device.sites.add('https://film.example/', 'Film');
    expect(await phone.account.signUp(who.email, who.password)).toBe(true);
    expect(await tv.account.signIn(who.email, who.password)).toBe(true);

    // Only a visit on the phone shows the icon; learning it is no change of the viewer's.
    phone.device.sites.learnIcons([{ url: 'https://film.example/x', at: now(), icon: 'https://film.example/i.png' }]);
    await phone.account.sync();
    expect(phone.device.sites.all()[0]!.icon).toBe('https://film.example/i.png');
    await tv.account.sync();
    expect(tv.device.sites.all()[0]!.icon).toBe('https://film.example/i.png');
    // Nor does it go when the other one rearranges its list.
    tv.device.sites.add('https://more.example/', 'More');
    await tv.account.sync();
    await phone.account.sync();
    expect(phone.device.sites.all().map((site) => site.icon)).toEqual(['https://film.example/i.png', undefined]);
  });

  it('write nothing when there is nothing new', async () => {
    const who = someone();
    const phone = gadget('phone');
    await phone.account.signUp(who.email, who.password);
    const before = [...documents.values()].map((document) => document.data);
    await phone.account.sync();
    await phone.account.sync();
    expect([...documents.values()].map((document) => document.data)).toEqual(before);
    expect(phone.account.state()).toMatchObject({ problem: null, busy: false });
  });

  it('lose nothing when both write at once', async () => {
    const who = someone();
    const phone = gadget('phone');
    const tv = gadget('tv');
    await phone.account.signUp(who.email, who.password);
    await tv.account.signIn(who.email, who.password);
    phone.device.history.add([visit('https://p.example/')]);
    tv.device.history.add([visit('https://t.example/')]);
    await Promise.all([phone.account.sync(), tv.account.sync()]);
    await phone.account.sync();
    await tv.account.sync();
    for (const device of [phone.device, tv.device]) expect(urls(device.history.all()).sort()).toEqual(['https://p.example/', 'https://t.example/']);
  });

  it('keeps nothing readable on the server', async () => {
    const who = someone();
    const phone = gadget('phone');
    phone.device.history.add([visit('https://very-private.example/', 'Secret title')]);
    documents.clear();
    await phone.account.signUp(who.email, who.password);
    const [stored] = [...documents.values()];
    const bytes = Buffer.from(stored!.data, 'base64').toString('latin1');
    expect(stored!.data + bytes).not.toContain('very-private');
    expect(bytes).not.toContain('Secret');
  });
});

describe('signing in and out', () => {
  it('says what was wrong', async () => {
    const who = someone();
    const phone = gadget('phone');
    expect(await phone.account.signUp(who.email, 'short')).toBe(false);
    expect(phone.account.state().problem).toBe('weakPassword');
    await phone.account.signUp(who.email, who.password);
    const other = gadget('tv');
    expect(await other.account.signIn(who.email, 'wrong-password')).toBe(false);
    expect(other.account.state()).toMatchObject({ email: null, problem: 'badCredentials' });
    expect(await other.account.signUp(who.email, who.password)).toBe(false);
    expect(other.account.state().problem).toBe('emailUsed');
    const off = createAccount({ config: accountConfig('http://127.0.0.1:9')!, vault: webVault, device: other.device, store: other.store, now });
    expect(await off.signIn(who.email, who.password)).toBe(false);
    expect(off.state().problem).toBe('offline');
  });

  it('is kept on the device, and signing out takes the history off it but not out of the account', async () => {
    const who = someone();
    const phone = gadget('phone');
    phone.device.history.add([visit('https://a.example/')]);
    phone.device.sites.add('https://site.example/');
    await phone.account.signUp(who.email, who.password);

    const restarted = phone.again();
    await restarted.start();
    expect(restarted.state()).toMatchObject({ email: who.email, problem: null });

    await restarted.signOut();
    expect(restarted.state().email).toBeNull();
    expect(phone.saved()).toBeNull();
    expect(phone.device.history.all()).toEqual([]);
    expect(urls(phone.device.sites.all())).toEqual(['https://site.example/']);

    await restarted.signIn(who.email, who.password);
    expect(urls(phone.device.history.all())).toEqual(['https://a.example/']);
  });

  it('removes the account and what it holds, and leaves the device as it is', async () => {
    const who = someone();
    const phone = gadget('phone');
    documents.clear();
    phone.device.history.add([visit('https://a.example/')]);
    await phone.account.signUp(who.email, who.password);
    expect(await phone.account.deleteAccount('not-the-password')).toBe(false);
    expect(documents.size).toBe(1);
    expect(await phone.account.deleteAccount(who.password)).toBe(true);
    expect(documents.size).toBe(0);
    expect(urls(phone.device.history.all())).toEqual(['https://a.example/']);
    expect(await phone.account.signIn(who.email, who.password)).toBe(false);
  });

  it('asks before throwing away what another password sealed', async () => {
    const who = someone();
    const phone = gadget('phone');
    await phone.account.signUp(who.email, who.password);
    // As after a password reset: the stored data no longer opens.
    const [uid] = [...documents.keys()].slice(-1);
    documents.set(uid!, { ...documents.get(uid!)!, data: Buffer.alloc(64, 7).toString('base64') });
    const tv = gadget('tv');
    expect(await tv.account.signIn(who.email, who.password)).toBe(false);
    expect(tv.account.state()).toMatchObject({ email: null, problem: 'unreadable' });
    expect(await tv.account.signIn(who.email, who.password, { startOver: true })).toBe(true);
    expect(tv.account.state().problem).toBeNull();
  });
});

describe('putting two copies together', () => {
  const base = parseData({});

  it('takes the look and the sites from whoever changed them last, and the account’s on a tie', () => {
    const light = parseData({ settings: { theme: 'light' }, settingsAt: 5 });
    const dark = parseData({ settings: { theme: 'dark' }, settingsAt: 9 });
    expect(merge(light, dark).settings.theme).toBe('dark');
    expect(merge(dark, light).settings.theme).toBe('dark');
    expect(merge(light, parseData({ settingsAt: 5 })).settings.theme).toBe('dark');
  });

  it('gives a device that joins the account’s look even if its own is newer', () => {
    const mine = parseData({ settings: { theme: 'light' }, settingsAt: 999 });
    expect(join(mine, parseData({ settingsAt: 5 }), 1000).settings.theme).toBe('dark');
  });

  it('drops anything that is not what it should be', () => {
    const data = parseData({ settings: { theme: 'x', startPage: 'https://evil.example/' }, sites: [{ url: 'javascript:alert(1)' }], history: [{ url: 'file:///etc', at: 1 }], removed: [1], cleared: ['x'] });
    expect(same(data, base)).toBe(true);
    expect(data.settings).not.toHaveProperty('startPage');
  });
});

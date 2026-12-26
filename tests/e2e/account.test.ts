// The account on the TV, against the stand-in server, with the shared code playing the part of the phone.
import { mkdtempSync, rmSync } from 'node:fs';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAccount, type Session } from '../../src/shared/account/account';
import { accountConfig } from '../../src/shared/account/config';
import { createDevice } from '../../src/shared/account/device';
import { webVault } from '../../src/shared/account/webcrypto';
import { buildApp } from '../../tools/build.mjs';
import { startFakeAccount } from '../../tools/fake-account.mjs';

vi.setConfig({ testTimeout: 30_000 });

// Made-up sign-ins for the stand-in server, which keeps them in memory.
const EMAIL = 'viewer@example.com';
const PASSWORD = 'stand-in-only-1';

const out = mkdtempSync(join(tmpdir(), 'seyir-account-'));
const HOME = pathToFileURL(join(out, 'index.html')).href;

let browser: Browser;
let server: Server;
let url = '';
let documents: Map<string, { data: string }>;
let users: Map<string, unknown>;
let page: Page;
const pageErrors: Error[] = [];

beforeAll(async () => {
  const fake = await startFakeAccount();
  ({ server, documents, users } = fake);
  url = `http://127.0.0.1:${fake.port}`;
  await buildApp({ out, accountUrl: url });
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser?.close();
  server?.close();
  rmSync(out, { recursive: true, force: true });
});

beforeEach(async () => {
  users.clear();
  documents.clear();
  page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'tr-TR' })).newPage();
  page.setDefaultTimeout(8_000);
  page.on('pageerror', (error) => pageErrors.push(error));
  await page.route(/^https:/, (route) => route.abort());
});

afterEach(async () => {
  await page.context().close();
  expect(pageErrors.splice(0)).toEqual([]);
});

/** The phone: the same shared code, with storage in memory. */
async function phone() {
  const values = new Map<string, string>();
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value) };
  const device = createDevice(storage, 'phone');
  let saved: Session | null = null;
  const account = createAccount({
    config: accountConfig(url)!,
    vault: webVault,
    device,
    store: { load: async () => saved, save: async (session) => void (saved = session), clear: async () => void (saved = null) },
  });
  expect(await account.signUp(EMAIL, PASSWORD)).toBe(true);
  return { account, device };
}

/** A phone with a look of its own, a site on its home screen and a page in its history. */
async function phoneWithThings() {
  const made = await phone();
  made.device.saveSettings({ theme: 'light', accent: 'sunset' });
  made.device.sites.add('https://tr.wikipedia.org/', 'Vikipedi');
  made.device.history.add([{ url: 'https://example.org/yazi', title: 'Telefonda okunan yazı', at: Date.now() - 60_000 }]);
  await made.account.sync();
  return made;
}

const theme = () => page.evaluate(() => [document.documentElement.dataset.theme, document.documentElement.style.getPropertyValue('--a')]);
const tiles = () => page.locator('#favourites .open .name').allTextContents();

async function signIn(password = PASSWORD): Promise<void> {
  await page.locator('#open-account').click();
  await page.locator('#account-email').fill(EMAIL);
  await page.locator('#account-password').fill(password);
  await page.locator('#account button[type="submit"]').click();
}

describe('signing in on the TV', () => {
  it('brings the home screen, the look and the history of the phone', async () => {
    await phoneWithThings();
    await page.goto(HOME);
    expect(await theme()).toEqual(['dark', '#7c5cff']);
    await signIn();
    await page.locator('#account-sync').waitFor();
    await expect.poll(() => page.locator('#account-status').textContent()).toMatch(/^Eşitlendi · \d\d:\d\d$/);
    await expect.poll(async () => (await theme())[0]).toBe('light');
    expect((await theme())[1]).not.toBe('#7c5cff');
    expect(await page.locator('#open-account').textContent()).toBe('V');

    await page.locator('#account .back').click();
    expect(await tiles()).toEqual(['Vikipedi']);
    await page.locator('#open-history').click();
    const entry = page.locator('#history-list .entry').first();
    expect(await entry.locator('.title').textContent()).toBe('Telefonda okunan yazı');
    expect(await entry.locator('.where').textContent()).toBe('example.org/yazi · Telefon');
  });

  it('sends what is done on the TV to the phone', async () => {
    const { account, device } = await phoneWithThings();
    await page.goto(HOME);
    await signIn();
    await page.locator('#account-sync').waitFor();
    await page.locator('#account .back').click();
    await page.locator('#address').fill('seyir.example.com');
    await page.locator('#add-favourite').click();
    await expect
      .poll(
        async () => {
          await account.sync();
          return device.sites.all().map((site) => site.url);
        },
        { timeout: 8_000 },
      )
      .toEqual(['https://tr.wikipedia.org/', 'https://seyir.example.com/']);
  });

  it('stays signed in when the app is opened again, and then shows what is new', async () => {
    const { account, device } = await phoneWithThings();
    await page.goto(HOME);
    await signIn();
    await page.locator('#account-sync').waitFor();
    device.sites.add('https://www.lg.com/', 'LG');
    await account.sync();
    await page.reload();
    await expect.poll(tiles).toEqual(['Vikipedi', 'LG']);
    expect(await page.locator('#open-account').textContent()).toBe('V');
  });

  it('keeps the password out of storage, and nothing readable on the server', async () => {
    await phoneWithThings();
    await page.goto(HOME);
    await signIn();
    await page.locator('#account-sync').waitFor();
    const kept = await page.evaluate(() => JSON.stringify(localStorage));
    expect(kept).not.toContain(PASSWORD);
    const sent = [...documents.values()][0]!.data;
    expect(Buffer.from(sent, 'base64').toString('utf8')).not.toContain('wikipedia');
  });

  it('says what is wrong with a wrong password, and keeps what was typed', async () => {
    await phoneWithThings();
    await page.goto(HOME);
    await signIn('not-the-password');
    await expect.poll(() => page.locator('#account .notice').textContent()).toBe('E-posta ya da şifre yanlış.');
    expect(await page.locator('#account-email').inputValue()).toBe(EMAIL);
    expect(await page.locator('#open-account.signed-in').count()).toBe(0);
  });

  it('can be done with the remote alone: the fields, the key to show the password, the button', async () => {
    await phone();
    await page.goto(HOME);
    await page.locator('#open-account').focus();
    await page.keyboard.press('Enter');
    const focused = () => page.evaluate(() => document.activeElement!.id || document.activeElement!.textContent);
    expect(await focused()).toBe('account-email');
    await page.keyboard.type(EMAIL);
    await page.keyboard.press('Enter');
    expect(await focused()).toBe('account-password');
    await page.keyboard.type(PASSWORD);
    await page.keyboard.press('ArrowDown');
    expect(await focused()).toBe('Giriş yap');
    await page.keyboard.press('Enter');
    await page.locator('#account-sync').waitFor();
    await expect.poll(focused).toBe('account-sync');
  });
});

describe('signing out on the TV', () => {
  it('asks twice, takes the history off the TV and leaves it in the account', async () => {
    const { account, device } = await phoneWithThings();
    await page.goto(HOME);
    await signIn();
    await page.locator('#account-sync').waitFor();
    await page.locator('#account-out').click();
    expect(await page.locator('#account-out').textContent()).toBe('Çıkmak için bir kez daha OK');
    await page.locator('#account-out').click();
    await page.locator('#account-email').waitFor();
    expect(await page.evaluate(() => [localStorage.getItem('tvb:account'), localStorage.getItem('tvb:history')])).toEqual([null, '[]']);

    await page.locator('#account .back').click();
    // The home screen and the look stay.
    expect(await tiles()).toEqual(['Vikipedi']);
    await account.sync();
    expect(device.history.all()).toHaveLength(1);
  });
});

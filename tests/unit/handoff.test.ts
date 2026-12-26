import { describe, expect, it } from 'vitest';
import { openMailbox, readBox, seal, writeBox } from '../../src/shared/handoff';

function storage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return { getItem: (key: string) => data[key] ?? null, setItem: (key: string, value: string) => void (data[key] = value) };
}

const VISIT = { url: 'https://secret-film.test/izle/42', title: 'Gizli film', at: 1_766_000_000_000 };

describe('a sealed request', () => {
  it('carries what the viewer asked of the start screen along with the page, and nothing else', async () => {
    const mailbox = await openMailbox(storage());
    expect(await mailbox.open(await seal(mailbox.publicKey, VISIT, 'add'))).toEqual({ ...VISIT, action: 'add' });
    expect(await mailbox.open(await seal(mailbox.publicKey, VISIT, 'history'))).toEqual({ ...VISIT, action: 'history' });
    // An action nobody offered is dropped, and the page is still just a visit.
    const odd = await seal(mailbox.publicKey, VISIT, 'format-disk' as never);
    expect(await mailbox.open(odd)).toEqual(VISIT);
  });
});

describe('a sealed visit', () => {
  it('opens for the start screen that made the key, and for nobody else', async () => {
    const mine = await openMailbox(storage());
    const sealed = await seal(mine.publicKey, VISIT);
    expect(await mine.open(sealed)).toEqual(VISIT);
    const stranger = await openMailbox(storage());
    expect(await stranger.open(sealed)).toBeNull();
  });

  it('shows nothing of the visit, and is new every time', async () => {
    const mailbox = await openMailbox(storage());
    const one = await seal(mailbox.publicKey, VISIT);
    const two = await seal(mailbox.publicKey, VISIT);
    expect(one).not.toBe(two);
    const plain = Buffer.from(one, 'base64').toString('latin1');
    expect(plain).not.toContain('secret-film');
    expect(plain).not.toContain('Gizli');
  });

  it('is refused when it was changed or was never one of ours', async () => {
    const mailbox = await openMailbox(storage());
    const bytes = Buffer.from(await seal(mailbox.publicKey, VISIT), 'base64');
    bytes[bytes.length - 3] ^= 1;
    expect(await mailbox.open(bytes.toString('base64'))).toBeNull();
    for (const junk of ['', 'abc', '!!!', 'A'.repeat(200)]) expect(await mailbox.open(junk)).toBeNull();
  });

  it('is refused when the sealed text is not a visit', async () => {
    const mailbox = await openMailbox(storage());
    const sealed = await seal(mailbox.publicKey, { url: 'javascript:alert(1)', title: 'x', at: 1 });
    expect(await mailbox.open(sealed)).toBeNull();
  });
});

describe('the start screen key', () => {
  it('is made once and kept', async () => {
    const kept = storage();
    const first = await openMailbox(kept);
    const again = await openMailbox(kept);
    expect(again.publicKey).toEqual(first.publicKey);
    expect(await again.open(await seal(first.publicKey, VISIT))).toEqual(VISIT);
  });

  it('is made again when what was kept is damaged', async () => {
    const kept = storage({ 'tvb:mailbox': '{oops' });
    const mailbox = await openMailbox(kept);
    expect(await mailbox.open(await seal(mailbox.publicKey, VISIT))).toEqual(VISIT);
  });

  it('is a public key only: the private half never appears in it', async () => {
    const { publicKey } = await openMailbox(storage());
    expect(publicKey).not.toHaveProperty('d');
  });
});

describe('the box in the launch parameters', () => {
  it('keeps what else is there', () => {
    const system = { launchParams: JSON.stringify({ displayAffinity: 0, target: 'https://a.test/' }) };
    writeBox(system, { key: { kty: 'EC' }, log: ['one'], look: { theme: 'light', accent: 'ocean', language: 'de', recordHistory: false } });
    expect(JSON.parse(system.launchParams)).toEqual({
      displayAffinity: 0,
      target: 'https://a.test/',
      tvb: { key: { kty: 'EC' }, log: ['one'], look: { theme: 'light', accent: 'ocean', language: 'de', recordHistory: false } },
    });
    expect(readBox(system)).toEqual({ key: { kty: 'EC' }, log: ['one'], look: { theme: 'light', accent: 'ocean', language: 'de', recordHistory: false } });
  });

  it('reads an object as well as text, and an empty box from anything else', () => {
    expect(readBox({ launchParams: { tvb: { key: { kty: 'EC' }, log: ['a'] } } })).toEqual({ key: { kty: 'EC' }, log: ['a'], look: null });
    for (const launchParams of [undefined, null, '', '{oops', '[1]', '7', { tvb: 5 }, { tvb: { key: 'x', log: 'y' } }]) {
      expect(readBox({ launchParams })).toEqual({ key: null, log: [], look: null });
    }
  });

  it('reads only a look that the settings know', () => {
    const look = (value: unknown) => readBox({ launchParams: { tvb: { look: value } } }).look;
    expect(look({ theme: 'light', accent: 'sunset', language: 'fr', startPage: 'https://a.test/' })).toEqual({ theme: 'light', accent: 'sunset', language: 'fr', recordHistory: true });
    // What is not known becomes the default, and what is not an object is no look at all.
    expect(look({ theme: 'neon', accent: '<script>', language: 'xx' })).toEqual({ theme: 'dark', accent: 'violet', language: 'auto', recordHistory: true });
    for (const bad of [null, 'light', 7, undefined]) expect(look(bad)).toBeNull();
  });

  it('keeps only text of a sensible size in the log', () => {
    const log = ['ok', 7, null, 'x'.repeat(5000), 'fine'];
    expect(readBox({ launchParams: JSON.stringify({ tvb: { key: null, log } }) }).log).toEqual(['ok', 'fine']);
  });
});

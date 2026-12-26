import { describe, expect, it } from 'vitest';
import { privacyParts } from '../../src/home/privacy';
import { LANGUAGES, type Language } from '../../src/shared/i18n';
import { verdict } from '../../src/home/safety';
import { type BridgeClass, callService } from '../../src/shared/luna';

const failed = (errorText: string) => JSON.stringify({ returnValue: false, errorCode: -1, errorText });

describe('whether sites can be opened on a TV', () => {
  it('says yes only when the Homebrew Channel service is plainly out of reach', () => {
    expect(verdict(failed('Service does not exist: org.webosbrew.hbchannel.service.'))).toBe('safe');
    expect(verdict(failed('Denied method call "getConfiguration" for category "/"'))).toBe('safe');
    expect(verdict(failed('Not permitted to send to org.webosbrew.hbchannel.service.'))).toBe('safe');
  });

  it('says no when the service answers, rooted or not, and whatever it answers', () => {
    expect(verdict(JSON.stringify({ returnValue: true, root: true }))).toBe('exposed');
    expect(verdict(JSON.stringify({ returnValue: true, root: false }))).toBe('exposed');
    expect(verdict(failed('Unknown method "getConfiguration" for category "/"'))).toBe('exposed');
    expect(verdict(JSON.stringify({ returnValue: false }))).toBe('exposed');
  });

  it('does not take silence or nonsense for a yes', () => {
    expect(verdict(null)).toBe('unknown');
    expect(verdict('')).toBe('unknown');
    expect(verdict('<html>')).toBe('unknown');
    expect(verdict('null')).toBe('unknown');
  });
});

describe('a call of a TV service', () => {
  const bridge = (respond: (send: (answer: string) => void) => void) =>
    function (this: any) {
      this.call = () => respond((answer) => this.onservicecallback(answer));
    } as unknown as BridgeClass;

  it('gives the answer, or null when none comes in time or the call cannot be made', async () => {
    expect(await callService(bridge((send) => send('{"a":1}')), 'luna://x/y', {}, 50)).toBe('{"a":1}');
    expect(await callService(bridge(() => {}), 'luna://x/y', {}, 10)).toBeNull();
    const broken = bridge(() => {
      throw new Error('no');
    });
    expect(await callService(broken, 'luna://x/y', {}, 50)).toBeNull();
  });
});

describe('the privacy policy in the app', () => {
  const all = Object.keys(LANGUAGES) as Language[];

  it('is there in every language, and tells what sites can read about the TV', () => {
    for (const language of all) {
      const parts = privacyParts(language, { account: true, contact: 'x@example.com' });
      expect(parts, language).toHaveLength(8);
      for (const part of parts) expect([part.title, ...part.text].every((line) => line.length > 3), `${language} ${part.title}`).toBe(true);
      expect(parts.at(-1)!.text.join()).toContain('x@example.com');
    }
    expect(privacyParts('en', { account: false }).map((part) => part.text.join()).join()).toContain('unique identifier');
  });

  it('leaves out the account in a build without one, and the contact while there is no address', () => {
    expect(privacyParts('tr', { account: false, contact: '' }).map((part) => part.title)).toEqual([
      'Kısaca',
      'Bu TV’de saklananlar',
      'İnternete gidenler',
      'Sitelerin görebildikleri',
      'Önemli: TV’nizin bilgileri',
      'Engelleme',
    ]);
  });
});

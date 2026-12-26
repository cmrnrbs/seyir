import { describe, expect, it } from 'vitest';
import info from '../../app/appinfo.json';

// Sites run inside this app, so what the app may reach is what every site may reach.
describe('appinfo.json', () => {
  it('keeps the normal trust level', () => {
    // "netcast" closed the TV service bridge to sites, but it also makes the TV present itself as an old
    // LG browser ("Chr0me", "LG NetCast.TV-2013 Compatible"). Video sites refused that browser: their
    // players stayed on a spinner, or an access-denied page came.
    expect(info).not.toHaveProperty('trustLevel');
  });

  it('asks for no permissions', () => {
    expect(info.requiredACG).toEqual([]);
  });
});

import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { version } from '../../chromium/manifest.json';

const id = 'io.github.cmrnrbs.seyir';
const run = (...args: string[]) => spawnSync('node', ['tools/release.mjs', ...args], { encoding: 'utf8' });

/** A package with nothing in it but who it is. */
function packaged(of: string): { dir: string; ipk: string } {
  const dir = mkdtempSync(join(tmpdir(), 'seyir-release-'));
  mkdirSync(join(dir, 'in'));
  writeFileSync(join(dir, 'in/control'), `Package: ${id}\nVersion: ${of}\nArchitecture: arm\n`);
  execFileSync('tar', ['-czf', join(dir, 'control.tar.gz'), '-C', join(dir, 'in'), 'control']);
  execFileSync('ar', ['-rcS', 'some.ipk', 'control.tar.gz'], { cwd: dir });
  return { dir, ipk: join(dir, 'some.ipk') };
}

describe('the release files', () => {
  it('describe the package they are made from, with its hash and size', () => {
    const { dir, ipk } = packaged(version);
    const out = join(dir, 'out');
    const made = run('--repo', 'octo/seyir', '--ipk', ipk, '--out', out);
    expect(made.status, made.stderr).toBe(0);
    const bytes = readFileSync(ipk);
    const manifest = JSON.parse(readFileSync(join(out, `${id}.manifest.json`), 'utf8'));
    const name = `${id}_${version}_arm.ipk`;
    expect(manifest).toMatchObject({
      id,
      version,
      type: 'native',
      rootRequired: false,
      sourceUrl: 'https://github.com/octo/seyir',
      ipkUrl: `https://github.com/octo/seyir/releases/download/v${version}/${name}`,
      ipkSize: bytes.length,
      ipkHash: { sha256: createHash('sha256').update(bytes).digest('hex') },
    });
    expect(readFileSync(join(out, name)).equals(bytes)).toBe(true);
    // The file for the central repository points at the same manifest, and says what a viewer has to know first.
    const listing = readFileSync(join(out, `${id}.yml`), 'utf8');
    expect(listing).toContain(`manifestUrl: https://github.com/octo/seyir/releases/latest/download/${id}.manifest.json`);
    expect(listing).toContain('pool: main');
    expect(listing).toContain('runs without its sandbox');
    expect(listing).toContain('written with coding agents');
    // Our own repository carries the manifest itself.
    const own = JSON.parse(readFileSync(join(out, 'webosbrew/apps.json'), 'utf8'));
    expect(own.packages.map((app: { manifest: unknown }) => app.manifest)).toEqual([manifest]);
  });

  it('are not made of a package of another version', () => {
    const { dir, ipk } = packaged('0.0.1');
    const made = run('--repo', 'octo/seyir', '--ipk', ipk, '--out', join(dir, 'out'));
    expect(made.status).toBe(1);
    expect(made.stderr).toContain('package it again');
  });

  it('are not made without a repository to point at', () => {
    expect(run().status).toBe(1);
    expect(run('--repo', 'no-slash').status).toBe(1);
  });
});

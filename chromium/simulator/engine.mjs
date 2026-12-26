import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, rename } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

export const output = fileURLToPath(new URL('../../dist/seyir-chromium/simulator/', import.meta.url));
const version = '151.0.7922.138';
const directory = join(output, '151');
export const executablePath = join(directory, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing');

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') throw Error('The pinned engine is for Apple Silicon Macs.');
  if (!existsSync(executablePath)) {
    await mkdir(directory, {recursive: true});
    const work = await mkdtemp(join(directory, 'download-'));
    try {
      const archive = join(work, 'chrome.zip');
      const url = 'https://storage.googleapis.com/chrome-for-testing-public/' + version + '/mac-arm64/chrome-mac-arm64.zip';
      execFileSync('curl', ['-fSL', '--proto', '=https', '--retry', '2', '-o', archive, url], {stdio:'inherit'});
      const digest = execFileSync('shasum', ['-a', '256', archive], {encoding:'utf8'}).split(' ')[0];
      if (digest !== 'a75add0d61f398ac7ec51237a10a8369688e3b78e8467612c3cfa5205e29abef') throw Error('Unexpected Chrome archive checksum');
      execFileSync('ditto', ['-xk', archive, work]);
      await rename(join(work, 'chrome-mac-arm64'), join(directory, 'chrome-mac-arm64'));
    } finally {
      await rm(work, {recursive: true, force: true});
    }
  }
  console.log('Chrome for Testing ' + version + ' ready');
}

import { readFileSync } from 'node:fs';
import type { Page } from 'playwright';
import { wrapLikeWebOS } from '../../tools/webos-inject.mjs';

export async function injectLikeWebOS(page: Page, scriptFile: string): Promise<void> {
  await page.addInitScript({ content: wrapLikeWebOS(readFileSync(scriptFile, 'utf8')) });
}

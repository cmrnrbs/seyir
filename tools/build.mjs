// Builds the packageable app folder in dist/app.
import { cpSync, rmSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));

/**
 * `accountUrl` is the address of the stand-in account server (tools/fake-account.mjs), for trying accounts
 * out without a Firebase project; empty in a real build.
 */
export async function buildApp({ out = `${root}dist/app`, accountUrl = '' } = {}) {
  rmSync(out, { recursive: true, force: true });
  cpSync(`${root}app`, out, { recursive: true });
  const common = { bundle: true, format: 'iife', target: 'chrome108', legalComments: 'none', define: { __ACCOUNT_URL__: JSON.stringify(accountUrl) } };
  await Promise.all([
    // webOS injects the file at exactly this path into the pages the app loads.
    esbuild.build({ ...common, entryPoints: [`${root}src/inject/index.ts`], outfile: `${out}/webOSUserScripts/userScript.js` }),
    esbuild.build({ ...common, entryPoints: [`${root}src/home/main.ts`], outfile: `${out}/home.js` }),
  ]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await buildApp({ accountUrl: process.env.SEYIR_ACCOUNT_URL });

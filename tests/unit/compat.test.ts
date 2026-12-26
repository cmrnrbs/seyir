// The tests run in a current Chromium, but the app has to run on the web engine of webOS 24
// (Chromium 108, 2022), the oldest the app supports. Nothing here would stop a call to something newer,
// since the engine of the tests has it, so this looks for what is known to be missing there.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });

const sources = [...files('src'), ...files('app').filter((path) => /\.(css|html|js)$/.test(path))].map((path) => ({ path, text: readFileSync(path, 'utf8') }));

/** [what is newer than Chromium 108, the pattern that finds it, the version that has it] */
const TOO_NEW: [string, RegExp, string][] = [
  ['URL.canParse', /URL\.canParse/, '120'],
  ['Array toSorted/toReversed/toSpliced', /\.(toSorted|toReversed|toSpliced)\(/, '110'],
  ['Promise.withResolvers', /Promise\.withResolvers/, '119'],
  ['Object.groupBy / Map.groupBy', /(Object|Map)\.groupBy/, '117'],
  ['Array.fromAsync', /Array\.fromAsync/, '121'],
  ['isWellFormed / toWellFormed', /\.(isWellFormed|toWellFormed)\(/, '111'],
  ['Set methods (union and the like)', /\.(union|intersection|difference|symmetricDifference|isSubsetOf|isSupersetOf|isDisjointFrom)\(/, '122'],
  ['AbortSignal.any', /AbortSignal\.any/, '116'],
  ['CSS color-mix', /color-mix\(/, '111'],
  ['CSS light-dark', /light-dark\(/, '123'],
  ['CSS text-wrap', /text-wrap\s*:/, '114'],
  ['CSS @starting-style', /@starting-style/, '117'],
  ['CSS popover', /:popover-open|\[popover\]/, '114'],
];

describe('the web engine of webOS 24', () => {
  for (const [what, pattern, since] of TOO_NEW) {
    it(`is not asked for ${what} (Chromium ${since})`, () => {
      const found = sources.filter(({ path, text }) => pattern.test(text.replace(/\/\/ .*|\/\*[\s\S]*?\*\//g, ''))).map(({ path }) => path);
      expect(found).toEqual([]);
    });
  }

  it('is not given nested CSS (Chromium 112)', () => {
    // A rule inside a rule: "{ ... & x {" or a selector line inside a block.
    const nested = sources.filter(({ path, text }) => /\.css$/.test(path) && /\{[^{}]*\n\s*&[\s.:#\[>+~][^{}]*\{/.test(text)).map(({ path }) => path);
    expect(nested).toEqual([]);
  });
});

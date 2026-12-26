// Turns an Adblock Plus format list (such as EasyList) into filters/easylist.json.
// Only what Seyir can apply is kept: whole ad hosts, plain CSS hiding rules, and the
// exceptions that stop those rules breaking particular sites.
// Usage: node tools/build-filters.mjs <list.txt>...
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// "@@||site^$generichide": leave the general hiding rules off on that site.
const NO_GENERIC = /^@@\|\|([a-z0-9.-]+\.[a-z]{2,})\^?\$(?:[a-z-]+,)*(?:generichide|elemhide)(?:,[a-z-]+)*$/i;
const HOST_RULE = /^\|\|([a-z0-9.-]+\.[a-z]{2,})\^(?:\$((?:third-party|popup)(?:,(?:third-party|popup))*))?$/i;
// Exceptions to the blocking of a host: where to, and which requests from which sites.
const ALLOW_RULE = /^@@(\|\|([a-z0-9.-]+\.[a-z]{2,})[^$]*)(?:\$(.+))?$/i;
// The names of the kinds of requests in Chromium's own rules (declarativeNetRequest).
const KINDS = {
  script: 'script', image: 'image', stylesheet: 'stylesheet', object: 'object', xmlhttprequest: 'xmlhttprequest',
  subdocument: 'sub_frame', media: 'media', font: 'font', ping: 'ping', websocket: 'websocket', other: 'other',
};
// Selector syntax only ad blockers understand.
const EXTENDED = /:(-abp-|has-text|contains|xpath|matches-css|upward|remove|style)\b|\+js\(/;

/** An exception as a rule for Chromium, or null when it is about something else (windows, hiding) or needs more. */
function allowRule(line) {
  const [, urlFilter, host, options] = ALLOW_RULE.exec(line) ?? [];
  if (!urlFilter || !/^[\x20-\x7e]+$/.test(line)) return null;
  const rule = { urlFilter: urlFilter.toLowerCase() };
  for (const option of options?.split(',') ?? []) {
    if (KINDS[option]) (rule.resourceTypes ??= []).push(KINDS[option]);
    else if (option.startsWith('domain=')) {
      const sites = option.slice(7).toLowerCase().split('|');
      const [on, off] = [sites.filter((site) => site[0] !== '~'), sites.filter((site) => site[0] === '~').map((site) => site.slice(1))];
      if (on.length) rule.initiatorDomains = on;
      if (off.length) rule.excludedInitiatorDomains = off;
    } else if (option !== 'third-party') return null;
  }
  return { host: host.toLowerCase(), rule };
}

/** Whether the list has this host or a domain above it. */
const covers = (hosts, name) => name.split('.').some((_, index, labels) => hosts.has(labels.slice(index).join('.')));

export function convert(text) {
  const hosts = new Set();
  const windows = new Set();
  const allowed = [];
  const selectors = new Set();
  const siteSelectors = {};
  const siteExceptions = {};
  const noGeneric = new Set();
  const nowhere = new Set();
  for (const line of text.split('\n').map((value) => value.trim())) {
    if (!line || line.startsWith('!') || line.startsWith('[')) continue;
    if (line.startsWith('@@')) {
      const site = NO_GENERIC.exec(line);
      if (site) noGeneric.add(site[1].toLowerCase());
      const exception = allowRule(line);
      if (exception) allowed.push(exception);
      continue;
    }
    const exception = /^([^#$]*)#@#(.+)$/.exec(line);
    if (exception) {
      const [, domains, selector] = exception;
      if (!domains) nowhere.add(selector);
      else for (const domain of domains.split(',')) (siteExceptions[domain] ??= []).push(selector);
      continue;
    }
    const host = HOST_RULE.exec(line);
    if (host) {
      (/popup/i.test(host[2]) ? windows : hosts).add(host[1].toLowerCase());
      continue;
    }
    const hiding = /^([^#$]*)##(.+)$/.exec(line);
    if (!hiding || EXTENDED.test(hiding[2])) continue;
    const [, domains, selector] = hiding;
    if (!domains) {
      selectors.add(selector);
      continue;
    }
    // A rule with exceptions ("~domain") would need more logic than we have.
    if (domains.includes('~')) continue;
    for (const domain of domains.split(',')) (siteSelectors[domain] ??= []).push(selector);
  }
  return {
    hosts: [...hosts],
    // Windows that open there are ads. Other requests there are not: some sites need them.
    windowHosts: [...windows].filter((host) => !hosts.has(host)),
    allowed: allowed.filter(({ host }) => covers(hosts, host)).map(({ rule }) => rule),
    selectors: [...selectors].filter((selector) => !nowhere.has(selector)),
    siteSelectors,
    siteExceptions,
    noGeneric: [...noGeneric],
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const inputs = process.argv.slice(2);
  if (!inputs.length) throw new Error('usage: node tools/build-filters.mjs <list.txt>...');
  const rules = convert(inputs.map((file) => readFileSync(file, 'utf8')).join('\n'));
  writeFileSync(new URL('../filters/easylist.json', import.meta.url), `${JSON.stringify(rules)}\n`);
  console.log(`${rules.hosts.length} hosts, ${rules.selectors.length} selectors, ${Object.keys(rules.siteSelectors).length} sites`);
}

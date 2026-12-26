// Drive LG's own app window and its separate remote control. The browser page
// underneath is used for assertions and to locate controls, never for input.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { strict as assert } from 'node:assert';
import { chromium } from 'playwright';
import { output } from './engine.mjs';
import { size } from './bridge.mjs';

export async function check({profile, page, home, demo}) {
  const port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0];
  const lg = await chromium.connectOverCDP('http://127.0.0.1:' + port, {timeout: 15000});
  try {
    const windows = lg.contexts()[0].pages();
    let screen, remote;
    for (const win of windows) {
      if ((await win.title()) === 'Seyir · Simülatör') screen = win;
      if ((await win.locator('body').innerText()).includes('Inspect')) remote = win;
    }
    assert.ok(screen && remote, 'LG screen and remote control required');
    screen.setDefaultTimeout(15000);
    const canvas = screen.locator('canvas');
    const frameCount = () => canvas.evaluate(c => Number(c.dataset.frames || 0));
    const waitFrames = count => screen.waitForFunction(n => Number(document.querySelector('canvas').dataset.frames) >= n, count);
    async function capture(name) {
      const data = await canvas.evaluate(c => c.toDataURL('image/jpeg', .94));
      await writeFile(join(output, name + '.jpg'), Buffer.from(data.split(',')[1], 'base64'));
    }
    await waitFrames(1);
    const area = await canvas.boundingBox();
    const pointer = async (x, y, click) => {
      const args = [area.x + area.width * x / size.width, area.y + area.height * y / size.height];
      if (click) await screen.mouse.click(...args);
      else await screen.mouse.move(...args);
    };
    const click = async locator => {
      await locator.waitFor({state:'visible'});
      const b = await locator.boundingBox();
      await pointer(b.x + b.width / 2, b.y + b.height / 2, true);
    };
    // Button centres on the 128 x 680 remote of webOS TV 26 Simulator 1.5.
    const press = async name => {
      const [x,y] = {ok:[64,377], up:[64,344], down:[64,410], right:[97,377], left:[30,377], back:[21,454]}[name];
      const [w,h] = await remote.evaluate(() => [innerWidth,innerHeight]);
      await remote.mouse.click(w * x / 128, h * y / 680, {delay:80});
    };
    await capture('seyir-home');
    const before = await frameCount();
    await page.evaluate(() => { location.hash = 'player-test'; location.reload(); });
    await page.waitForFunction(() => {
      const v = document.querySelector('video');
      return v?.currentTime > 1 && v.getVideoPlaybackQuality().totalVideoFrames > 3;
    });
    await waitFrames(before + 5);
    console.log('LG ekranında oynatma başladı. Çizilen kare sayısı', await frameCount() - before);
    await press('ok');
    await page.waitForFunction(() => document.querySelector('video')?.paused === true);
    await press('right');
    await page.waitForFunction(() => document.querySelector('video')?.currentTime >= 10);
    await page.waitForFunction(() => !document.querySelector('video').seeking);
    // Check a blue pixel in the decoded LG frame, not just the browser DOM.
    const checkBlue = async (locator, fraction) => {
      const b = await locator.boundingBox();
      await screen.waitForFunction(({x, y}) => {
        const ctx = document.querySelector('canvas').getContext('2d');
        const pixels = ctx.getImageData(x - 2, y - 2, 5, 5).data;
        return pixels.some((value, i) => i % 4 === 2 && value > 175);
      }, {x: b.x + b.width * fraction, y: b.y + b.height / 2}).catch(async e => {
        await capture('seyir-failed');
        throw e;
      });
    };
    await checkBlue(page.locator('#tvb-ui .progress'), .32);
    await capture('seyir-player');
    await press('left');
    await page.waitForFunction(() => document.querySelector('video')?.currentTime < 10);
    await press('back');
    await page.locator('video').waitFor({state:'detached'});
    await page.locator('#greeting').waitFor();
    console.log('LG kumandası ile OK, ileri sar, geri sar ve geri dönüş geçti.');
    const address = '127.0.0.1:' + demo.port;
    const site = 'http://' + address + '/';
    await click(page.locator('#address'));
    await screen.keyboard.type(address);
    await page.waitForFunction(url => document.querySelector('#address').value === url, address);
    await press('ok');
    await page.waitForURL(site);
    await page.locator('html[data-tv-browser="injected"]').waitFor();
    await page.locator('a:focus').waitFor();
    await press('ok');
    await page.waitForURL(site + 'film/izle');
    await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2);
    assert.deepEqual(demo.requests.slice(0,3), ['/film/ac','/film/izle','/film/klip.webm']);
    console.log('Adres girişi, film bağlantısı, HTTP 302 ve video isteğine kadar oturum çerezi geçti.');
    await page.locator('#tvb-ui .fab').waitFor({state:'visible'});
    await checkBlue(page.locator('#tvb-ui .fab'), .25);
    // Wait for the counter in the decoded preview instead of capturing the
    // empty media element while the WebM is loading.
    const preview = await page.locator('video').boundingBox();
    await screen.waitForFunction(({x, y, width, height}) => {
      const ctx = document.querySelector('canvas').getContext('2d');
      const data = ctx.getImageData(x + width / 2 - 70, y + height / 2 - 22, 140, 44).data;
      return data.some((value, i) => i % 4 === 0 && value > 210);
    }, preview);
    await capture('seyir-film');
    const start = await frameCount();
    await click(page.locator('#tvb-ui .fab'));
    await page.waitForFunction(() => {
      const video = document.querySelector('video');
      return !video.paused && video.currentTime > 1 && video.getVideoPlaybackQuality().totalVideoFrames > 3;
    });
    await waitFrames(start + 4);
    assert.deepEqual(await page.locator('video').boundingBox(), {x: 0, y: 0, ...size});
    await press('back');
    await page.locator('#tvb-ui[data-playing]').waitFor({state:'detached'});
    await pointer(120, 1);
    const bar = page.locator('#tvb-ui .bar');
    // It comes over the film's page, in a tab of its own, and the site opens there.
    const over = page.context().waitForEvent('page');
    await click(bar.getByRole('button', {name:/Ana sayfa|Ana ekran|Home/i}).first());
    const film = page;
    page = await over;
    await page.waitForURL(home);
    await page.locator('#recent .chip').first().waitFor();
    await page.locator('#address:focus').waitFor();
    await page.locator('#tabs .chip').first().waitFor();
    // The window has to have gone over to the new tab before the remote speaks to it.
    await screen.waitForTimeout(1200);
    await press('down');
    await page.locator('#tabs button:focus').waitFor();
    await press('down');
    await page.locator('.tiles button:focus').waitFor();
    if (!await page.locator('.tiles .open:focus').count()) await press('left');
    await page.locator('.tiles .open:focus').waitFor();
    await press('ok');
    await page.waitForURL(site);
    assert.equal(film.url(), site + 'film/izle');
    await click(page.locator('a'));
    await page.waitForURL(site + 'film/izle');
    await page.locator('video').waitFor();
    assert.equal(demo.requests.filter(url => url === '/film/izle').length, 2);
    console.log('Sayfa içi oynatıcı, Geri, araç çubuğu, Ana sayfa ve geçmiş geçti.');
    // Tabs: the LG window follows to the start screen in a new tab, and Back returns to the film.
    await page.waitForSelector('html[data-tv-browser="injected"]');
    await pointer(120, 300);
    await pointer(120, 1);
    const opened = page.context().waitForEvent('page');
    await click(page.locator('#tvb-ui .bar').getByRole('button', {name:/Sekmeler|Tabs/i}).first());
    const list = await opened;
    await list.locator('#tabs .chip:focus').waitFor();
    await screen.waitForTimeout(1200);
    await capture('seyir-sekmeler');
    await press('back');
    await list.waitForEvent('close');
    assert.equal(page.url(), site + 'film/izle');
    console.log('Sekmeler: açık sekmelerin listesi ve Geri ile filme dönüş geçti.');
  } finally {
    await lg.close();
  }
}

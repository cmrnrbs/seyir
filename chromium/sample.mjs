// Generate an original silent WebM through Playwright. Only the synthetic page is recorded.
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const dir = fileURLToPath(new URL('../dist/seyir-chromium/media/', import.meta.url));
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({ chromiumSandbox: process.platform === 'darwin' });
try {
  const size = { width: 960, height: 540 };
  const page = await browser.newPage({ viewport: size, recordVideo: { dir, size } });
  const recording = page.video();
  await page.setContent('<style>body {margin:0;background:#0a0c18}</style><canvas width="960" height="540"></canvas>');
  await page.evaluate(() => {
    const g = document.querySelector('canvas').getContext('2d');
    const begin = performance.now();
    const draw = now => {
      const t = Math.max(0, (now - begin) / 1000);
      const sky = g.createLinearGradient(0, 0, 940, 540);
      sky.addColorStop(0, '#12102d');
      sky.addColorStop(1, '#0d2943');
      g.fillStyle = sky;
      g.fillRect(0, 0, 960, 540);
      g.font = 'bold 27px sans-serif';
      g.fillStyle = '#f3f4ff';
      g.fillText('Seyir   /   Chromium', 54, 62);
      g.font = '23px sans-serif';
      g.fillStyle = '#b1c8df';
      g.fillText('Yerel oynatma testi', 690, 62);
      for (let i = 0; i < 5; i++) {
        g.beginPath();
        const a = i * 1.26 + t * (i % 2 ? -.84 : .65);
        g.arc(480, 265, 104 + 12 * i, a, a + 1.45);
        g.strokeStyle = ['#8a7eff', '#70ecdb', '#588df7', '#baafff', '#88ceff'][i];
        g.lineWidth = 6;
        g.lineCap = 'round';
        g.stroke();
      }
      g.font = 'bold 54px monospace';
      g.fillStyle = '#fbfbff';
      g.fillText('00:' + String(Math.floor(t)).padStart(2, '0'), 399, 284);
      g.fillStyle = '#344963';
      g.fillRect(54, 466, 852, 7);
      g.fillStyle = '#70ecdb';
      g.fillRect(54, 466, 852 * Math.min(1, t / 20), 7);
      requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
  });
  await page.waitForTimeout(20000);
  await page.close();
  await recording.saveAs(resolve(dir, 'sample.webm'));
  await recording.delete();
  console.error('Saved 20s sample');
} finally {
  await browser.close();
}

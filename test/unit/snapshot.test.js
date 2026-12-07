import assert from 'node:assert/strict';
import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { saveSnapshot } from '../../src/snapshot.js';
import { readDefaultSelectors } from '../../src/selectors.js';

let browser;

before(async () => {
  browser = await chromium.launch({ headless: true });
});

after(async () => {
  await browser?.close();
});

async function tempHome(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'instagram-clear-snapshot-'));
  t.after(async () => {
    await rm(dir, { recursive: true, force: true });
  });
  return dir;
}

test('saveSnapshot writes page.html, screenshot.png and report.json', async (t) => {
  const home = await tempHome(t);
  const context = await browser.newContext();
  t.after(async () => {
    await context.close();
  });
  const page = await context.newPage();
  await page.setContent('<html><body><h1>snapshot marker</h1></body></html>');
  const lookup = readDefaultSelectors().selectButton;
  const now = new Date('2026-12-08T10:15:30.123Z');

  const dir = await saveSnapshot({
    page,
    home,
    mode: 'comments',
    step: 'select',
    key: 'selectButton',
    lookup,
    message: 'no selectButton match',
    selectorsVersion: 1,
    toolVersion: '0.1.0',
    now,
  });

  assert.equal(dir, path.join(home, 'snapshots', '2026-12-08T10-15-30-123Z'));
  await access(path.join(dir, 'page.html'));
  await access(path.join(dir, 'screenshot.png'));

  const html = await readFile(path.join(dir, 'page.html'), 'utf8');
  assert.match(html, /snapshot marker/);

  const png = await readFile(path.join(dir, 'screenshot.png'));
  assert.equal(png[0], 0x89);
  assert.equal(png.subarray(1, 4).toString('ascii'), 'PNG');
  assert.ok(png.length > 0);

  const report = JSON.parse(await readFile(path.join(dir, 'report.json'), 'utf8'));
  assert.deepEqual(report, {
    time: '2026-12-08T10:15:30.123Z',
    url: page.url(),
    mode: 'comments',
    step: 'select',
    key: 'selectButton',
    lookup,
    message: 'no selectButton match',
    selectorsVersion: 1,
    toolVersion: '0.1.0',
  });
});

test('saveSnapshot still writes report.json when capture fails', async (t) => {
  const home = await tempHome(t);
  const fakePage = {
    url: () => 'https://example.test/your_activity/interactions/comments',
    content: async () => {
      throw new Error('html capture failed');
    },
    screenshot: async () => {
      throw new Error('screenshot capture failed');
    },
  };

  const dir = await saveSnapshot({
    page: fakePage,
    home,
    mode: 'comments',
    step: 'pick',
    key: 'itemCheckbox',
    lookup: { css: 'div' },
    message: 'nothing matched',
    selectorsVersion: 1,
    toolVersion: '0.1.0',
    now: new Date('2026-12-08T10:15:30.123Z'),
  });

  const report = JSON.parse(await readFile(path.join(dir, 'report.json'), 'utf8'));
  assert.equal(report.url, 'https://example.test/your_activity/interactions/comments');
  assert.equal(report.key, 'itemCheckbox');
  assert.equal(report.captureErrors.length, 2);
  assert.deepEqual(report.captureErrors.map((entry) => entry.part).sort(), ['html', 'screenshot']);
  assert.match(report.captureErrors[0].message, /capture failed/);
  await assert.rejects(access(path.join(dir, 'page.html')));
  await assert.rejects(access(path.join(dir, 'screenshot.png')));
});

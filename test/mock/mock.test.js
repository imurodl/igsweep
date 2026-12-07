import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startMockServer } from './server.js';

const COMMENTS_PATH = '/your_activity/interactions/comments';
const LIKES_PATH = '/your_activity/interactions/likes';
const ERROR_TEXT = 'There was a problem with removing some or all of your content. Try removing it again.';
const OUTLINE = 'div[style*="circle__outline"]';

async function clickBySelector(page, selector) {
  await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) { throw new Error('mock element not found: ' + sel); }
    el.click();
  }, selector);
}

async function clickDialogButtonByText(page, text) {
  await page.evaluate((label) => {
    const buttons = Array.from(document.querySelectorAll('div[role="dialog"] button'));
    const button = buttons.find((b) => {
      const inner = b.querySelector('div');
      const value = inner ? inner.textContent.trim() : b.textContent.trim();
      return value === label;
    });
    if (!button) { throw new Error('mock dialog button not found: ' + label); }
    button.click();
  }, text);
}

async function innerTextOf(page, selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    return el ? (el.innerText || '') : null;
  }, selector);
}

async function countMatching(page, selector) {
  return page.evaluate((sel) => document.querySelectorAll(sel).length, selector);
}

async function displayOf(page, selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    return el ? getComputedStyle(el).display : null;
  }, selector);
}

async function waitFor(page, predicate, timeout = 8000) {
  await page.waitForFunction(predicate, null, { timeout });
}

async function openAuthedPage(browser, server, path) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(server.url + path);
  await page.waitForFunction(() => window.location.pathname === '/accounts/login/', null, { timeout: 8000 });
  await page.evaluate(() => { document.getElementById('mock-login').click(); });
  await page.waitForFunction(() => window.location.pathname === '/', null, { timeout: 8000 });
  await page.goto(server.url + path);
  return { context, page };
}

async function removeOneItem(page, actionText) {
  actionText = actionText || 'Delete';
  await clickBySelector(page, '#mock-select');
  await waitFor(page, () => document.querySelectorAll('div[style*="circle__outline"]').length > 0);
  const outline = OUTLINE;
  await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    el.setAttribute('data-probe', '1');
  }, outline);
  await clickBySelector(page, outline);
  await waitFor(page, () => {
    const boxes = document.querySelectorAll('div.mock-checkbox');
    for (let i = 0; i < boxes.length; i++) {
      const boxStyle = boxes[i].getAttribute('style') || '';
      if (boxStyle.indexOf('circle-check__filled') !== -1) { return true; }
    }
    return false;
  });
  await waitFor(page, () => !!document.getElementById('mock-footer'));
  await clickBySelector(page, '#mock-action');
  await waitFor(page, () => {
    const dialog = document.getElementById('mock-dialog');
    return dialog && getComputedStyle(dialog).display !== 'none';
  });
  await clickDialogButtonByText(page, actionText);
}

test('activity pages redirect to login without sessionid and the login button sets it', async () => {
  const server = await startMockServer({ comments: 1, likes: 0, port: 0 });
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(server.url + COMMENTS_PATH);
    await page.waitForFunction(() => window.location.pathname === '/accounts/login/', null, { timeout: 8000 });
    assert.equal(page.url(), server.url + '/accounts/login/');
    await page.evaluate(() => { document.getElementById('mock-login').click(); });
    await page.waitForFunction(() => window.location.pathname === '/', null, { timeout: 8000 });
    const cookie = await page.evaluate(() => document.cookie);
    assert.match(cookie, /sessionid=mock-session/);
    await page.goto(server.url + COMMENTS_PATH);
    await waitFor(page, () => document.querySelectorAll('[data-item-id]').length > 0);
  } finally {
    await browser.close();
    await server.close();
  }
});

test('rows appear after renderDelayMs', async () => {
  const server = await startMockServer({ comments: 3, likes: 0, renderDelayMs: 1000, port: 0 });
  const browser = await chromium.launch({ headless: true });
  try {
    const { context, page } = await openAuthedPage(browser, server, COMMENTS_PATH);
    await page.goto(server.url + COMMENTS_PATH);
    assert.equal(await countMatching(page, '[data-item-id]'), 0);
    await waitFor(page, () => document.querySelectorAll('[data-item-id]').length > 0);
    assert.equal(await countMatching(page, '[data-item-id]'), 3);
  } finally {
    await browser.close();
    await server.close();
  }
});

test('select mode adds outlined checkboxes and footer only appears with a selection', async () => {
  const server = await startMockServer({ comments: 2, likes: 0, port: 0 });
  const browser = await chromium.launch({ headless: true });
  try {
    const { context, page } = await openAuthedPage(browser, server, COMMENTS_PATH);
    await page.goto(server.url + COMMENTS_PATH);
    await waitFor(page, () => document.querySelectorAll('[data-item-id]').length > 0);
    assert.equal(await displayOf(page, '#mock-footer'), null);
    await clickBySelector(page, '#mock-select');
    await waitFor(page, () => document.querySelectorAll('div[style*="circle__outline"]').length > 0);
    const style = await page.evaluate(() => document.querySelector('div[style*="circle__outline"]').getAttribute('style'));
    assert.ok(style.includes('circle__outline__24-4x.png'));
    assert.ok(style.includes('width: 24px'));
    assert.ok(style.includes('height: 24px'));
    assert.ok(style.includes('background-color: rgb(0, 0, 0);'));
    assert.equal(await displayOf(page, '#mock-footer'), null);
    await clickBySelector(page, 'div[style*="circle__outline"]');
    await waitFor(page, () => {
      const boxes = document.querySelectorAll('div.mock-checkbox');
      for (let i = 0; i < boxes.length; i++) {
        const boxStyle = boxes[i].getAttribute('style') || '';
        if (boxStyle.indexOf('circle-check__filled') !== -1) { return true; }
      }
      return false;
    });
    assert.equal(await displayOf(page, '#mock-footer'), 'block');
    assert.equal(await innerTextOf(page, '#mock-action'), 'Delete');
  } finally {
    await browser.close();
    await server.close();
  }
});

test('confirming removal closes the dialog, updates state and rebuilds the list', async () => {
  const server = await startMockServer({ comments: 2, likes: 0, renderDelayMs: 300, port: 0 });
  const browser = await chromium.launch({ headless: true });
  try {
    const { context, page } = await openAuthedPage(browser, server, COMMENTS_PATH);
    await page.goto(server.url + COMMENTS_PATH);
    await waitFor(page, () => document.querySelectorAll('[data-item-id]').length > 0);
    await removeOneItem(page);
    await waitFor(page, () => document.querySelectorAll('[data-probe]').length === 0);
    await waitFor(page, () => document.querySelectorAll('[data-item-id]').length === 1);
    assert.equal(server.state.removed, 1);
    assert.equal(server.state.comments, 1);
    assert.equal(server.state.likes, 0);
    assert.equal(server.state.removalRequests, 1);
    assert.equal(await innerTextOf(page, '#mock-select'), 'Select');
    assert.equal(await displayOf(page, '#mock-dialog'), 'none');
  } finally {
    await browser.close();
    await server.close();
  }
});

test('pageSize limits how many items are rendered', async () => {
  const server = await startMockServer({ comments: 45, likes: 0, pageSize: 30, port: 0 });
  const browser = await chromium.launch({ headless: true });
  try {
    const { context, page } = await openAuthedPage(browser, server, COMMENTS_PATH);
    await page.goto(server.url + COMMENTS_PATH);
    await waitFor(page, () => document.querySelectorAll('[data-item-id]').length > 0);
    assert.equal(await countMatching(page, '[data-item-id]'), 30);
    const payload = await page.evaluate(async () => {
      const response = await fetch('/__mock/items?mode=comments');
      return response.json();
    });
    assert.equal(payload.items.length, 30);
    assert.equal(payload.remaining, 15);
  } finally {
    await browser.close();
    await server.close();
  }
});

test('empty state shows the expected text and no select button when nothing remains', async () => {
  const server = await startMockServer({ comments: 1, likes: 1, port: 0 });
  const browser = await chromium.launch({ headless: true });
  try {
    const { context, page } = await openAuthedPage(browser, server, COMMENTS_PATH);
    await page.goto(server.url + COMMENTS_PATH);
    await waitFor(page, () => document.querySelectorAll('[data-item-id]').length > 0);
    await removeOneItem(page);
    await waitFor(page, () => {
      const empty = document.getElementById('mock-empty');
      return empty && getComputedStyle(empty).display !== 'none';
    });
    assert.equal(await innerTextOf(page, '#mock-empty'), "You haven't commented on anything");
    const commentsHasSelect = await page.evaluate(() => Array.from(document.querySelectorAll('span')).some((s) => (s.innerText || '').trim() === 'Select'));
    assert.equal(commentsHasSelect, false);

    const likes = await openAuthedPage(browser, server, LIKES_PATH);
    const likesPage = likes.page;
    await likesPage.goto(server.url + LIKES_PATH);
    await waitFor(likesPage, () => document.querySelectorAll('[data-item-id]').length > 0);
    await removeOneItem(likesPage, 'Unlike');
    await likesPage.waitForFunction(() => {
      const empty = document.getElementById('mock-empty');
      return empty && getComputedStyle(empty).display !== 'none';
    }, null, { timeout: 8000 });
    assert.equal(await innerTextOf(likesPage, '#mock-empty'), "You haven't liked anything");
    const likesHasSelect = await likesPage.evaluate(() => Array.from(document.querySelectorAll('span')).some((s) => (s.innerText || '').trim() === 'Select'));
    assert.equal(likesHasSelect, false);
  } finally {
    await browser.close();
    await server.close();
  }
});

test('rate limit replaces the confirm dialog and liftRateLimit restores removals', async () => {
  const server = await startMockServer({ comments: 5, likes: 0, rateLimitAfter: 1, port: 0 });
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(server.url + COMMENTS_PATH);
    await page.waitForFunction(() => window.location.pathname === '/accounts/login/', null, { timeout: 8000 });
    await page.evaluate(() => { document.getElementById('mock-login').click(); });
    await page.waitForFunction(() => window.location.pathname === '/', null, { timeout: 8000 });
    await page.goto(server.url + COMMENTS_PATH);
    await waitFor(page, () => document.querySelectorAll('[data-item-id]').length > 0);
    await removeOneItem(page);
    await waitFor(page, () => document.querySelectorAll('[data-probe]').length === 0);
    await waitFor(page, () => document.querySelectorAll('[data-item-id]').length === 4);
    assert.equal(server.state.removed, 1);
    assert.equal(server.state.comments, 4);
    assert.equal(server.state.removalRequests, 1);

    await removeOneItem(page);
    await waitFor(page, () => {
      const dialog = document.getElementById('mock-dialog');
      return dialog && getComputedStyle(dialog).display !== 'none';
    });
    const dialogText = await page.evaluate(() => document.querySelector('div[role="dialog"]').innerText);
    assert.ok(dialogText.includes(ERROR_TEXT));
    const labels = await page.evaluate(() => Array.from(document.querySelectorAll('div[role="dialog"] button')).map((b) => {
      const inner = b.querySelector('div');
      return inner ? inner.textContent.trim() : b.textContent.trim();
    }));
    assert.deepEqual(labels, ['OK']);
    await clickDialogButtonByText(page, 'OK');
    await waitFor(page, () => {
      const dialog = document.getElementById('mock-dialog');
      return !dialog || getComputedStyle(dialog).display === 'none';
    });
    await waitFor(page, () => document.querySelectorAll('[data-item-id]').length === 4);
    assert.equal(server.state.removed, 1);
    assert.equal(server.state.comments, 4);
    assert.equal(server.state.removalRequests, 2);

    server.liftRateLimit();
    await removeOneItem(page);
    await waitFor(page, () => document.querySelectorAll('[data-item-id]').length === 3);
    assert.equal(server.state.removed, 2);
    assert.equal(server.state.comments, 3);
  } finally {
    await browser.close();
    await server.close();
  }
});

test('renamed variant shows Choose instead of Select', async () => {
  const server = await startMockServer({ comments: 2, likes: 0, variant: 'renamed', port: 0 });
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(server.url + COMMENTS_PATH);
    await page.waitForFunction(() => window.location.pathname === '/accounts/login/', null, { timeout: 8000 });
    await page.evaluate(() => { document.getElementById('mock-login').click(); });
    await page.waitForFunction(() => window.location.pathname === '/', null, { timeout: 8000 });
    await page.goto(server.url + COMMENTS_PATH);
    await waitFor(page, () => document.querySelectorAll('[data-item-id]').length > 0);
    assert.equal(await innerTextOf(page, '#mock-select'), 'Choose');
    await removeOneItem(page);
    await waitFor(page, () => document.querySelectorAll('[data-item-id]').length === 1);
    assert.equal(server.state.removed, 1);
    assert.equal(server.state.comments, 1);
  } finally {
    await browser.close();
    await server.close();
  }
});

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { runWipe } from '../../src/engine.js';
import { readDefaultSelectors } from '../../src/selectors.js';

const baseUrl = 'http://127.0.0.1:9';

let browser;

before(async () => {
  browser = await chromium.launch({ headless: true });
});

after(async () => {
  await browser?.close();
});

function mockHtml(overrides = {}) {
  const config = {
    items: 3,
    emptyText: "You haven't commented on anything",
    actionText: 'Delete',
    selectText: 'Select',
    rateLimitAfter: null,
    failFirstRemoval: false,
    renderDelayMs: 0,
    ...overrides,
  };

  return `<!doctype html>
<html>
<head><meta charset="utf-8"><title>inline mock</title></head>
<body>
<div id="app"></div>
<script>
(() => {
  const config = ${JSON.stringify(config)};
  const app = document.getElementById('app');
  let remaining = config.items;
  let selectMode = false;
  const selected = new Set();
  let removed = 0;
  let failedOnce = window.name === 'failed-once';

  function makeSpan(text) {
    const span = document.createElement('span');
    span.textContent = text;
    return span;
  }

  function makeButton(text) {
    const button = document.createElement('button');
    const label = document.createElement('div');
    label.textContent = text;
    button.append(label);
    return button;
  }

  function render() {
    window.__renderCount = (window.__renderCount || 0) + 1;
    app.innerHTML = '';

    if (remaining <= 0) {
      app.append(makeSpan(config.emptyText));
      return;
    }

    const header = document.createElement('div');
    const select = makeSpan(selectMode ? 'Cancel' : config.selectText);
    select.id = 'select';
    select.addEventListener('click', () => {
      selectMode = !selectMode;
      if (!selectMode) {
        selected.clear();
      }
      render();
    });
    header.append(select);
    app.append(header);

    const list = document.createElement('div');
    list.id = 'list';
    for (let index = 0; index < remaining; index += 1) {
      const row = document.createElement('div');
      row.className = 'row';
      row.append(document.createTextNode('item ' + index));
      if (selectMode) {
        const box = document.createElement('div');
        box.style.cssText = selected.has(index)
          ? 'mask-image: url("circle-check__filled__24-4x.png"); width: 24px; height: 24px;'
          : 'mask-image: url("circle__outline__24-4x.png"); width: 24px; height: 24px; background-color: rgb(0, 0, 0);';
        box.addEventListener('click', () => {
          if (selected.has(index)) {
            selected.delete(index);
          } else {
            selected.add(index);
          }
          render();
        });
        row.prepend(box);
      }
      list.append(row);
    }
    app.append(list);

    if (selectMode && selected.size > 0) {
      const footer = document.createElement('div');
      const action = makeSpan(config.actionText);
      action.id = 'action';
      action.addEventListener('click', openDialog);
      footer.append(action);
      app.append(footer);
    }
  }

  function openDialog() {
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    dialog.id = 'confirm-dialog';
    const title = document.createElement('div');
    title.textContent = 'Remove selected items?';

    const confirm = makeButton(config.actionText);
    confirm.id = 'confirm';
    confirm.addEventListener('click', confirmRemoval);

    const cancel = makeButton('Cancel');
    cancel.id = 'cancel';
    cancel.addEventListener('click', () => dialog.remove());

    dialog.append(title, confirm, cancel);
    app.append(dialog);
  }

  function showProblem() {
    app.innerHTML = '';
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    dialog.id = 'problem-dialog';
    const text = document.createElement('div');
    text.textContent = 'There was a problem with removing some or all of your content. Try removing it again.';
    const ok = makeButton('OK');
    ok.addEventListener('click', () => {
      selectMode = false;
      selected.clear();
      render();
    });
    dialog.append(text, ok);
    app.append(dialog);
  }

  function confirmRemoval() {
    const dialog = document.getElementById('confirm-dialog');
    if (!dialog) {
      return;
    }
    if (config.rateLimitAfter !== null && removed >= config.rateLimitAfter) {
      showProblem();
      return;
    }
    if (config.failFirstRemoval && !failedOnce) {
      failedOnce = true;
      window.name = 'failed-once';
      showProblem();
      return;
    }

    remaining -= selected.size;
    removed += selected.size;
    selected.clear();
    selectMode = false;
    app.innerHTML = '';
    if (config.renderDelayMs > 0) {
      setTimeout(render, config.renderDelayMs);
    } else {
      render();
    }
  }

  if (config.renderDelayMs > 0) {
    setTimeout(render, config.renderDelayMs);
  } else {
    render();
  }
})();
</script>
</body>
</html>`;
}

function wipeOptions(overrides = {}) {
  return {
    mode: 'comments',
    baseUrl,
    selectors: readDefaultSelectors(),
    batch: 10,
    max: null,
    dryRun: false,
    onRateLimit: 'stop',
    waitMinutes: 1,
    delayMs: 10,
    timeoutMs: 500,
    onEvent: () => {},
    saveSnapshot: async () => '/tmp/snapshot',
    sleep: async () => {},
    ...overrides,
  };
}

async function withPage(html, fn, { dataUrl = false, cookie = true } = {}) {
  const context = await browser.newContext();
  try {
    if (cookie) {
      await context.addCookies([{ name: 'sessionid', value: 'mock-session', url: `${baseUrl}/` }]);
    }
    const page = await context.newPage();
    if (dataUrl) {
      await page.goto(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    } else {
      await page.setContent(html);
    }
    return await fn(page);
  } finally {
    await context.close();
  }
}

test('a normal run empties the list and counts every round', async () => {
  await withPage(mockHtml({ items: 5 }), async (page) => {
    const events = [];
    const result = await runWipe(page, wipeOptions({
      batch: 2,
      onEvent: (event) => events.push(event),
    }));

    assert.equal(result.status, 'done');
    assert.equal(result.total, 5);
    assert.equal(result.reason, 'empty');
    assert.deepEqual(
      events.filter((event) => event.event === 'batch').map((event) => event.selected),
      [2, 2, 1],
    );
    assert.match(await page.textContent('#app'), /You haven't commented on anything/);
  });
});

test('--max stops after the first round that reaches it', async () => {
  await withPage(mockHtml({ items: 5 }), async (page) => {
    const events = [];
    const result = await runWipe(page, wipeOptions({
      batch: 2,
      max: 3,
      onEvent: (event) => events.push(event),
    }));

    assert.equal(result.status, 'done');
    assert.equal(result.reason, 'max');
    assert.equal(result.total, 4);
    assert.deepEqual(
      events.filter((event) => event.event === 'batch').map((event) => event.total),
      [2, 4],
    );
    assert.equal(await page.locator('#list .row').count(), 1);
  });
});

test('a dry run selects items but never removes them', async () => {
  await withPage(mockHtml({ items: 3 }), async (page) => {
    const events = [];
    const result = await runWipe(page, wipeOptions({
      batch: 2,
      dryRun: true,
      onEvent: (event) => events.push(event),
    }));

    assert.equal(result.status, 'done');
    assert.equal(result.reason, 'dry_run');
    assert.equal(result.total, 0);
    assert.equal(events.filter((event) => event.event === 'batch').length, 0);
    assert.deepEqual(
      events.filter((event) => event.event === 'dry_run').map((event) => event.selected),
      [2],
    );
    assert.equal(await page.locator('#list .row').count(), 3);
    assert.equal(await page.locator('div[style*="circle-check__filled"]').count(), 2);
  });
});

test('an empty page at the start finishes immediately', async () => {
  await withPage(mockHtml({ items: 0 }), async (page) => {
    let snapshotCalls = 0;
    const result = await runWipe(page, wipeOptions({
      saveSnapshot: async () => {
        snapshotCalls += 1;
        return '/tmp/snapshot';
      },
    }));

    assert.equal(result.status, 'done');
    assert.equal(result.reason, 'empty');
    assert.equal(result.total, 0);
    assert.equal(snapshotCalls, 0);
  });
});

test('an empty state right after entering select mode finishes done, not selector_failed', async () => {
  const html = `<!doctype html>
<html>
<body>
<header><span id="select">Select</span></header>
<main><div id="list"></div></main>
<script>
document.getElementById('select').addEventListener('click', function () {
  this.textContent = 'Cancel';
  const empty = document.createElement('span');
  empty.textContent = "You haven't commented on anything";
  document.getElementById('list').appendChild(empty);
});
</script>
</body>
</html>`;

  await withPage(html, async (page) => {
    const snapshotCalls = [];
    const events = [];
    const result = await runWipe(page, wipeOptions({
      timeoutMs: 500,
      delayMs: 10,
      saveSnapshot: async (args) => {
        snapshotCalls.push(args);
        return '/tmp/snapshot';
      },
      onEvent: (event) => events.push(event),
    }));

    assert.equal(result.status, 'done');
    assert.equal(result.reason, 'empty');
    assert.equal(result.total, 0);
    assert.equal(snapshotCalls.length, 0);
    assert.equal(events.some((event) => event.event === 'selector_failed'), false);
    assert.match(await page.textContent('#list'), /You haven't commented on anything/);
  });
});

test('a rate limit stops with status rate_limited and adds nothing to the total', async () => {
  await withPage(mockHtml({ items: 3, rateLimitAfter: 0 }), async (page) => {
    const events = [];
    const result = await runWipe(page, wipeOptions({
      batch: 2,
      onRateLimit: 'stop',
      onEvent: (event) => events.push(event),
    }));

    assert.equal(result.status, 'rate_limited');
    assert.equal(result.total, 0);
    assert.deepEqual(
      events.filter((event) => event.event === 'rate_limited').map((event) => event.action),
      ['stop'],
    );
    assert.equal(await page.locator('#list .row').count(), 3);
  });
});

test('a rate limit with wait sleeps, reloads and finishes the next round', async () => {
  const html = mockHtml({ items: 2, failFirstRemoval: true });
  await withPage(html, async (page) => {
    const events = [];
    const sleeps = [];
    const result = await runWipe(page, wipeOptions({
      batch: 10,
      onRateLimit: 'wait',
      waitMinutes: 0.5,
      onEvent: (event) => events.push(event),
      sleep: async (ms) => {
        sleeps.push(ms);
        await new Promise((resolve) => setTimeout(resolve, 0));
      },
    }));

    assert.equal(result.status, 'done');
    assert.equal(result.reason, 'empty');
    assert.equal(result.total, 2);
    assert.deepEqual(
      events.filter((event) => event.event === 'rate_limited').map((event) => event.action),
      ['wait'],
    );
    const wait = sleeps.find((ms) => ms >= 20_000);
    assert.ok(wait >= 27_000 && wait <= 33_000, `unexpected wait ${wait}`);
  }, { dataUrl: true });
});

test('a missing Select lookup fails with a selectButton snapshot', async () => {
  await withPage(mockHtml({ items: 3, selectText: 'Choose' }), async (page) => {
    const snapshotCalls = [];
    const events = [];
    const result = await runWipe(page, wipeOptions({
      timeoutMs: 60,
      delayMs: 10,
      saveSnapshot: async (args) => {
        snapshotCalls.push(args);
        return '/snapshots/selector';
      },
      onEvent: (event) => events.push(event),
    }));

    assert.equal(result.status, 'selector_failed');
    assert.equal(result.key, 'selectButton');
    assert.equal(result.step, 'select');
    assert.equal(result.snapshot, '/snapshots/selector');
    assert.equal(snapshotCalls.length, 1);
    assert.equal(snapshotCalls[0].key, 'selectButton');
    assert.equal(snapshotCalls[0].step, 'select');
    assert.deepEqual(
      events.filter((event) => event.event === 'selector_failed').map((event) => event.snapshot),
      ['/snapshots/selector'],
    );
    assert.equal(await page.locator('#list .row').count(), 3);
  });
});

test('the page may rebuild its DOM between rounds', async () => {
  await withPage(mockHtml({ items: 4, renderDelayMs: 40 }), async (page) => {
    const result = await runWipe(page, wipeOptions({
      batch: 2,
      timeoutMs: 2000,
      sleep: async (ms) => {
        await new Promise((resolve) => setTimeout(resolve, Math.min(ms, 10)));
      },
    }));

    assert.equal(result.status, 'done');
    assert.equal(result.reason, 'empty');
    assert.equal(result.total, 4);
    assert.ok(await page.evaluate(() => window.__renderCount) >= 3);
  });
});

function trackEvaluations(page) {
  let calls = 0;
  const evaluate = page.evaluate.bind(page);
  page.evaluate = (...args) => {
    calls += 1;
    return evaluate(...args);
  };
  return () => calls;
}

test('a missing session cookie returns not_logged_in before touching the page', async () => {
  await withPage(mockHtml({ items: 2 }), async (page) => {
    const evaluations = trackEvaluations(page);
    const result = await runWipe(page, wipeOptions());
    assert.equal(result.status, 'not_logged_in');
    assert.equal(result.total, 0);
    assert.equal(evaluations(), 0);
  }, { cookie: false });
});

test('a cookie lookup error returns not_logged_in before touching the page', async () => {
  await withPage(mockHtml({ items: 2 }), async (page) => {
    page.context().cookies = async () => {
      throw new Error('cookie store unavailable');
    };
    const evaluations = trackEvaluations(page);
    const result = await runWipe(page, wipeOptions());
    assert.equal(result.status, 'not_logged_in');
    assert.equal(result.total, 0);
    assert.equal(evaluations(), 0);
  });
});

test('waiting for the first checkbox does not exceed timeoutMs', async () => {
  await withPage(mockHtml({ items: 3 }), async (page) => {
    let slept = 0;
    const selectors = readDefaultSelectors();
    selectors.itemCheckbox = { css: 'div[style*="never-appears"]' };
    const result = await runWipe(page, wipeOptions({
      selectors,
      timeoutMs: 95,
      delayMs: 10,
      sleep: async (ms) => {
        slept += ms;
      },
    }));

    assert.equal(result.status, 'selector_failed');
    assert.equal(result.key, 'itemCheckbox');
    assert.equal(result.step, 'pick');
    assert.ok(slept <= 105, `slept ${slept}ms`);
  });
});

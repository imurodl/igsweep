import { isLoggedIn } from './browser.js';

const DEFAULT_SLEEP = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function positiveDelay(delayMs) {
  const value = Number(delayMs);
  return Number.isFinite(value) && value > 0 ? value : 1;
}

function attemptCount(timeoutMs, delayMs) {
  const timeout = Number(timeoutMs);
  const total = Number.isFinite(timeout) && timeout > 0 ? timeout : 0;
  return Math.max(1, Math.ceil(total / positiveDelay(delayMs)));
}

export async function countMatches(page, lookup) {
  return page.evaluate((spec) => {
    const nodes = Array.from(document.querySelectorAll(spec.css));
    let count = 0;
    for (const node of nodes) {
      const text = typeof node.innerText === 'string' ? node.innerText : (node.textContent ?? '');
      if (typeof spec.text === 'string' && text.trim() !== spec.text) {
        continue;
      }
      if (typeof spec.contains === 'string' && !text.includes(spec.contains)) {
        continue;
      }
      count += 1;
    }
    return count;
  }, lookup);
}

async function clickMatch(page, lookup, index = 0) {
  return page.evaluate(({ spec, target }) => {
    const nodes = Array.from(document.querySelectorAll(spec.css));
    const matches = nodes.filter((node) => {
      const text = typeof node.innerText === 'string' ? node.innerText : (node.textContent ?? '');
      if (typeof spec.text === 'string' && text.trim() !== spec.text) {
        return false;
      }
      if (typeof spec.contains === 'string' && !text.includes(spec.contains)) {
        return false;
      }
      return true;
    });
    const element = matches[target];
    if (!element) {
      return false;
    }
    element.click();
    return true;
  }, { spec: lookup, target: index });
}

async function safeCount(page, lookup) {
  try {
    return await countMatches(page, lookup);
  } catch {
    return 0;
  }
}

async function safeClick(page, lookup, index = 0) {
  try {
    return await clickMatch(page, lookup, index);
  } catch {
    return false;
  }
}

async function matchesAny(page, lookups) {
  const list = Array.isArray(lookups) ? lookups : [lookups];
  for (const lookup of list) {
    if (!lookup || typeof lookup.css !== 'string') {
      continue;
    }
    if ((await safeCount(page, lookup)) > 0) {
      return true;
    }
  }
  return false;
}

function pagePath(page) {
  try {
    return new URL(page.url()).pathname;
  } catch {
    return '';
  }
}

function onLoginPage(page, selectors) {
  const loginPath = selectors?.paths?.login;
  return typeof loginPath === 'string' && pagePath(page).startsWith(loginPath);
}

async function waitForReady(page, { selectors, mode, delayMs, timeoutMs, sleep }) {
  const attempts = attemptCount(timeoutMs, delayMs);
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (onLoginPage(page, selectors)) {
      return 'not_logged_in';
    }
    if (await matchesAny(page, selectors.emptyState[mode])) {
      return 'empty';
    }
    if ((await safeCount(page, selectors.selectButton)) > 0) {
      return 'ready';
    }
    if (attempt < attempts - 1) {
      await sleep(delayMs);
    }
  }
  return 'missing';
}

async function waitForCheckbox(page, lookup, { emptyLookups, delayMs, timeoutMs, sleep }) {
  const polls = attemptCount(timeoutMs, delayMs);
  for (let poll = 0; poll < polls; poll += 1) {
    if (await matchesAny(page, emptyLookups)) {
      return 'empty';
    }
    if ((await safeCount(page, lookup)) > 0) {
      return 'found';
    }
    if (poll < polls - 1) {
      await sleep(delayMs);
    }
  }
  return 'missing';
}

async function selectItems(page, lookup, { emptyLookups, batch, delayMs, timeoutMs, sleep }) {
  const waited = await waitForCheckbox(page, lookup, { emptyLookups, delayMs, timeoutMs, sleep });
  if (waited !== 'found') {
    return { selected: 0, empty: waited === 'empty' };
  }

  let selected = 0;
  let misses = 0;

  while (selected < batch && misses < batch) {
    if ((await safeCount(page, lookup)) === 0) {
      break;
    }
    if (await safeClick(page, lookup, 0)) {
      selected += 1;
      misses = 0;
    } else {
      misses += 1;
    }
    await sleep(delayMs);
  }

  return { selected, empty: false };
}

export async function runWipe(page, {
  mode,
  baseUrl,
  selectors,
  batch = 20,
  max = null,
  dryRun = false,
  onRateLimit = 'stop',
  waitMinutes = 60,
  delayMs = 1000,
  timeoutMs = 30000,
  onEvent,
  saveSnapshot,
  sleep = DEFAULT_SLEEP,
} = {}) {
  const attempts = attemptCount(timeoutMs, delayMs);
  const batchSize = Math.min(100, Math.max(1, Math.floor(Number(batch) || 20)));
  const maxTotal = Number.isFinite(Number(max)) && Number(max) > 0 ? Math.floor(Number(max)) : null;
  let total = 0;

  const emit = (event, data = {}) => {
    if (typeof onEvent === 'function') {
      onEvent({ event, ...data });
    }
  };

  const failSelector = async (key, step, message) => {
    let snapshot;
    if (typeof saveSnapshot === 'function') {
      snapshot = await saveSnapshot({ key, step, message });
    }
    emit('selector_failed', { key, step, snapshot });
    return { status: 'selector_failed', total, key, step, snapshot };
  };

  const rateLimit = async () => {
    if (await matchesAny(page, selectors.errorDialogOk)) {
      await safeClick(page, selectors.errorDialogOk, 0);
      await sleep(delayMs);
    }
    emit('rate_limited', { total, action: onRateLimit });

    if (onRateLimit !== 'wait') {
      return 'stop';
    }

    const factor = 0.9 + Math.random() * 0.2;
    await sleep(Math.round(Number(waitMinutes) * 60_000 * factor));
    try {
      await page.reload({ waitUntil: 'domcontentloaded' });
    } catch {
      // The next round polls the page again and reports a selector failure if it never settles.
    }
    return 'wait';
  };

  if (baseUrl && !(await isLoggedIn(page.context(), baseUrl, selectors.sessionCookie))) {
    return { status: 'not_logged_in', total: 0 };
  }

  while (true) {
    const ready = await waitForReady(page, { selectors, mode, delayMs, timeoutMs, sleep });
    if (ready === 'not_logged_in') {
      return { status: 'not_logged_in', total };
    }
    if (ready === 'empty') {
      return { status: 'done', total, reason: 'empty' };
    }
    if (ready === 'missing') {
      return failSelector('selectButton', 'select', `no selectButton match within ${timeoutMs}ms`);
    }

    let enteredSelectMode = false;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      if (await safeClick(page, selectors.selectButton, 0)) {
        enteredSelectMode = true;
        break;
      }
      await sleep(delayMs);
    }
    if (!enteredSelectMode) {
      return failSelector('selectButton', 'select', `could not click selectButton within ${timeoutMs}ms`);
    }
    await sleep(delayMs);

    const picked = await selectItems(page, selectors.itemCheckbox, {
      emptyLookups: selectors.emptyState[mode],
      batch: batchSize,
      delayMs,
      timeoutMs,
      sleep,
    });
    if (picked.empty) {
      return { status: 'done', total, reason: 'empty' };
    }
    const selected = picked.selected;
    if (selected === 0) {
      if (await matchesAny(page, selectors.errorDialog)) {
        if ((await rateLimit()) === 'stop') {
          return { status: 'rate_limited', total };
        }
        continue;
      }
      return failSelector('itemCheckbox', 'pick', `no itemCheckbox match within ${timeoutMs}ms`);
    }

    if (dryRun) {
      emit('dry_run', { mode, selected });
      return { status: 'done', total, reason: 'dry_run', selected };
    }

    await sleep(delayMs);

    let rateLimited = false;
    let actionClicked = false;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      if (await matchesAny(page, selectors.errorDialog)) {
        rateLimited = true;
        break;
      }
      if (await safeClick(page, selectors.actionButton[mode], 0)) {
        actionClicked = true;
        break;
      }
      await sleep(delayMs);
    }
    if (rateLimited) {
      if ((await rateLimit()) === 'stop') {
        return { status: 'rate_limited', total };
      }
      continue;
    }
    if (!actionClicked) {
      return failSelector('actionButton', 'remove', `no actionButton.${mode} match within ${timeoutMs}ms`);
    }

    await sleep(delayMs);

    let confirmClicked = false;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      if (await matchesAny(page, selectors.errorDialog)) {
        rateLimited = true;
        break;
      }
      if (await safeClick(page, selectors.confirmButton[mode], 0)) {
        confirmClicked = true;
        break;
      }
      await sleep(delayMs);
    }
    if (rateLimited) {
      if ((await rateLimit()) === 'stop') {
        return { status: 'rate_limited', total };
      }
      continue;
    }
    if (!confirmClicked) {
      return failSelector('confirmButton', 'confirm', `no confirmButton.${mode} match within ${timeoutMs}ms`);
    }

    for (let attempt = 0; attempt < attempts; attempt += 1) {
      if (await matchesAny(page, selectors.errorDialog)) {
        rateLimited = true;
        break;
      }
      if (!(await matchesAny(page, selectors.confirmButton[mode]))) {
        break;
      }
      await sleep(delayMs);
    }
    if (rateLimited) {
      if ((await rateLimit()) === 'stop') {
        return { status: 'rate_limited', total };
      }
      continue;
    }

    let roundOk = false;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      if (await matchesAny(page, selectors.errorDialog)) {
        rateLimited = true;
        break;
      }
      if (await matchesAny(page, selectors.emptyState[mode])) {
        roundOk = true;
        break;
      }
      if ((await safeCount(page, selectors.selectButton)) > 0) {
        roundOk = true;
        break;
      }
      await sleep(delayMs);
    }
    if (rateLimited) {
      if ((await rateLimit()) === 'stop') {
        return { status: 'rate_limited', total };
      }
      continue;
    }
    if (!roundOk) {
      if (onLoginPage(page, selectors)) {
        return { status: 'not_logged_in', total };
      }
      return failSelector('selectButton', 'select', `the page did not return to the item list after removing ${selected} items`);
    }

    total += selected;
    emit('batch', { mode, selected, removed: selected, total });
    if (maxTotal !== null && total >= maxTotal) {
      return { status: 'done', total, reason: 'max' };
    }
  }
}

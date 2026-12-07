import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  SelectorConfigError,
  loadSelectors,
  mergeSelectors,
  readDefaultSelectors,
  validateSelectors,
} from '../../src/selectors.js';

function defaults() {
  return readDefaultSelectors();
}

async function tempHome(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'instagram-clear-selectors-'));
  t.after(async () => {
    await rm(dir, { recursive: true, force: true });
  });
  return dir;
}

test('mergeSelectors keeps default values that the override does not mention', () => {
  const merged = mergeSelectors(defaults(), {
    selectButton: { text: 'Choose' },
    paths: { comments: '/custom/comments' },
  });

  assert.deepEqual(merged.selectButton, { css: 'span', text: 'Choose' });
  assert.equal(merged.paths.comments, '/custom/comments');
  assert.equal(merged.paths.login, '/accounts/login/');
  assert.equal(merged.paths.likes, '/your_activity/interactions/likes');
  assert.equal(merged.version, 1);
});

test('mergeSelectors replaces arrays whole instead of merging by index', () => {
  const merged = mergeSelectors(defaults(), {
    emptyState: {
      comments: [{ css: 'div', text: 'Nothing here' }],
      likes: [{ css: 'div', text: 'No likes' }, { css: 'span', text: 'Empty' }],
    },
  });

  assert.deepEqual(merged.emptyState.comments, [{ css: 'div', text: 'Nothing here' }]);
  assert.equal(merged.emptyState.likes.length, 2);
  assert.deepEqual(merged.emptyState.likes[1], { css: 'span', text: 'Empty' });
});

test('mergeSelectors replaces lookup leaves whole', () => {
  const merged = mergeSelectors(defaults(), {
    itemCheckbox: { css: 'div[data-checkbox]' },
    actionButton: { comments: { css: 'button', text: 'Remove' } },
  });

  assert.deepEqual(merged.itemCheckbox, { css: 'div[data-checkbox]' });
  assert.ok(!Object.hasOwn(merged.itemCheckbox, 'text'));
  assert.deepEqual(merged.actionButton.comments, { css: 'button', text: 'Remove' });
  assert.deepEqual(merged.actionButton.likes, { css: 'span', text: 'Unlike' });
});

test('loadSelectors merges defaults, the home file and the extra file in order', async (t) => {
  const home = await tempHome(t);
  const extraFile = path.join(home, 'extra.json');
  await writeFile(path.join(home, 'selectors.json'), JSON.stringify({
    selectButton: { text: 'Choose' },
    sessionCookie: 'from-home',
  }));
  await writeFile(extraFile, JSON.stringify({
    selectButton: { css: 'button', text: 'Select' },
    sessionCookie: 'from-extra',
  }));

  const selectors = await loadSelectors({ home, selectorsFile: extraFile });

  assert.deepEqual(selectors.selectButton, { css: 'button', text: 'Select' });
  assert.equal(selectors.sessionCookie, 'from-extra');
  assert.equal(selectors.paths.comments, '/your_activity/interactions/comments');
});

test('loadSelectors without override files returns the defaults', async (t) => {
  const home = await tempHome(t);
  const selectors = await loadSelectors({ home });
  assert.deepEqual(selectors, defaults());
});

test('validateSelectors rejects an unknown version and names the key', () => {
  const config = defaults();
  config.version = 2;
  assert.throws(() => validateSelectors(config), (error) => {
    assert.ok(error instanceof SelectorConfigError);
    assert.match(error.message, /version/);
    return true;
  });
});

test('validateSelectors names a missing top-level key', () => {
  const config = defaults();
  delete config.sessionCookie;
  assert.throws(() => validateSelectors(config), /sessionCookie/);
});

test('validateSelectors names a lookup without css', () => {
  const config = defaults();
  config.selectButton = { text: 'Select' };
  assert.throws(() => validateSelectors(config), /selectButton/);
});

test('validateSelectors names the exact bad emptyState lookup', () => {
  const config = defaults();
  config.emptyState.likes[1] = { text: 'No results' };
  assert.throws(() => validateSelectors(config), /emptyState\.likes\[1\]/);
});

test('validateSelectors rejects a non-object config', () => {
  assert.throws(() => validateSelectors([]), /JSON object/);
});

test('loadSelectors reports invalid JSON in an override file', async (t) => {
  const home = await tempHome(t);
  await writeFile(path.join(home, 'selectors.json'), '{ not json');
  await assert.rejects(
    loadSelectors({ home }),
    (error) => error instanceof SelectorConfigError && error.message.includes('not valid JSON'),
  );
});

test('loadSelectors rejects a missing --selectors file', async (t) => {
  const home = await tempHome(t);
  await assert.rejects(
    loadSelectors({ home, selectorsFile: path.join(home, 'missing.json') }),
    (error) => error instanceof SelectorConfigError && error.message.includes('does not exist'),
  );
});

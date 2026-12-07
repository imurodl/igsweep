import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { cliArgs, cleanupHome, makeHome, runCli, startMock } from './helpers.js';

test('selectors init creates selectors.json and show prints merged config', async (t) => {
  const home = await makeHome();
  const server = await startMock({});
  t.after(async () => {
    await server.close();
    await cleanupHome(home);
  });

  const init = await runCli(['selectors', 'init', ...cliArgs(server.url)], { home });
  assert.equal(init.code, 0, init.stderr);

  const file = path.join(home, 'selectors.json');
  const written = JSON.parse(await readFile(file, 'utf8'));
  assert.equal(written.version, 1);
  assert.ok(written.selectButton);

  const show = await runCli(['selectors', 'show', ...cliArgs(server.url)], { home });
  assert.equal(show.code, 0, show.stderr);

  const merged = JSON.parse(show.stdout);
  assert.equal(merged.version, 1);
  assert.equal(merged.selectButton.text, 'Select');
});

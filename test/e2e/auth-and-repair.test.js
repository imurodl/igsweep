import { test } from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { cliArgs, cleanupHome, jsonEvents, makeHome, runCli, seedSession, startMock } from './helpers.js';

test('not logged in exits 3 and removes nothing', async (t) => {
  const home = await makeHome();
  const server = await startMock({ comments: 10, likes: 5 });
  t.after(async () => {
    await server.close();
    await cleanupHome(home);
  });

  const run = await runCli(['comments', '--yes', ...cliArgs(server.url)], { home });
  assert.equal(run.code, 3, run.stderr);

  const events = jsonEvents(run);
  assert.ok(events.some((e) => e.event === 'not_logged_in'), 'missing not_logged_in event');

  assert.equal(server.state.comments, 10);
  assert.equal(server.state.removalRequests, 0);
});

test('renamed variant fails with selector_failed and saves a snapshot', async (t) => {
  const home = await makeHome();
  const server = await startMock({ comments: 10, variant: 'renamed' });
  t.after(async () => {
    await server.close();
    await cleanupHome(home);
  });
  await seedSession(home, server.url);

  const run = await runCli(['comments', '--yes', ...cliArgs(server.url)], { home });
  assert.equal(run.code, 4, run.stderr);

  const events = jsonEvents(run);
  const failed = events.find((e) => e.event === 'selector_failed');
  assert.ok(failed, 'missing selector_failed event');
  assert.equal(failed.key, 'selectButton');
  assert.ok(failed.snapshot, 'missing snapshot path');

  for (const file of ['page.html', 'screenshot.png', 'report.json']) {
    await access(path.join(failed.snapshot, file));
  }
  const report = JSON.parse(await readFile(path.join(failed.snapshot, 'report.json'), 'utf8'));
  assert.equal(report.key, 'selectButton');
  assert.equal(report.step, 'select');

  assert.equal(server.state.comments, 10);
  assert.equal(server.state.removalRequests, 0);
});

test('selectors.json override repairs the renamed page', async (t) => {
  const home = await makeHome();
  const server = await startMock({ comments: 10, variant: 'renamed' });
  t.after(async () => {
    await server.close();
    await cleanupHome(home);
  });
  await seedSession(home, server.url);

  const first = await runCli(['comments', '--yes', ...cliArgs(server.url)], { home });
  assert.equal(first.code, 4, first.stderr);

  await writeFile(
    path.join(home, 'selectors.json'),
    JSON.stringify({ selectButton: { css: 'span', text: 'Choose' } }),
  );

  const second = await runCli(['comments', '--yes', ...cliArgs(server.url)], { home });
  assert.equal(second.code, 0, second.stderr);

  const events = jsonEvents(second);
  const done = events.at(-1);
  assert.equal(done.event, 'done');
  assert.equal(done.reason, 'empty');
  assert.equal(done.total, 10);

  assert.equal(server.state.comments, 0);
});

test('selectors.json override makes doctor healthy on renamed page', async (t) => {
  const home = await makeHome();
  const server = await startMock({ comments: 5, likes: 7, variant: 'renamed' });
  t.after(async () => {
    await server.close();
    await cleanupHome(home);
  });
  await seedSession(home, server.url);

  const before = await runCli(['doctor', ...cliArgs(server.url)], { home });
  assert.equal(before.code, 4, before.stderr);

  await writeFile(
    path.join(home, 'selectors.json'),
    JSON.stringify({ selectButton: { css: 'span', text: 'Choose' } }),
  );

  const after = await runCli(['doctor', ...cliArgs(server.url)], { home });
  assert.equal(after.code, 0, after.stderr);

  const doctor = jsonEvents(after).find((e) => e.event === 'doctor');
  assert.equal(doctor.ok, true);
});

test('doctor reports ok on healthy pages', async (t) => {
  const home = await makeHome();
  const server = await startMock({ comments: 5, likes: 7 });
  t.after(async () => {
    await server.close();
    await cleanupHome(home);
  });
  await seedSession(home, server.url);

  const run = await runCli(['doctor', ...cliArgs(server.url)], { home });
  assert.equal(run.code, 0, run.stderr);

  const events = jsonEvents(run);
  const doctor = events.find((e) => e.event === 'doctor');
  assert.ok(doctor, 'missing doctor event');
  assert.equal(doctor.loggedIn, true);
  assert.equal(doctor.ok, true);

  assert.equal(server.state.removalRequests, 0);
});

test('doctor exits 4 on renamed page', async (t) => {
  const home = await makeHome();
  const server = await startMock({ comments: 5, likes: 7, variant: 'renamed' });
  t.after(async () => {
    await server.close();
    await cleanupHome(home);
  });
  await seedSession(home, server.url);

  const run = await runCli(['doctor', ...cliArgs(server.url)], { home });
  assert.equal(run.code, 4, run.stderr);

  const events = jsonEvents(run);
  const doctor = events.find((e) => e.event === 'doctor');
  assert.ok(doctor, 'missing doctor event');
  assert.equal(doctor.loggedIn, true);
  assert.equal(doctor.ok, false);
});

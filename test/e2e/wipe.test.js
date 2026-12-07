import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cliArgs, cleanupHome, jsonEvents, makeHome, runCli, seedSession, startMock } from './helpers.js';

test('comments --yes removes all 45 comments in batches and exits 0', async (t) => {
  const home = await makeHome();
  const server = await startMock({ comments: 45 });
  t.after(async () => {
    await server.close();
    await cleanupHome(home);
  });
  await seedSession(home, server.url);

  const run = await runCli(['comments', '--yes', '--batch', '20', ...cliArgs(server.url)], { home });
  assert.equal(run.code, 0, run.stderr);

  const events = jsonEvents(run);
  const batches = events.filter((e) => e.event === 'batch');
  assert.ok(batches.length >= 2, `expected multiple batch events, got ${batches.length}`);
  const done = events.at(-1);
  assert.equal(done.event, 'done');
  assert.equal(done.reason, 'empty');
  assert.equal(done.total, 45);
  assert.equal(done.mode, 'comments');

  assert.equal(server.state.comments, 0);
  assert.equal(server.state.removed, 45);
});

test('likes --yes removes all 30 likes and exits 0', async (t) => {
  const home = await makeHome();
  const server = await startMock({ likes: 30 });
  t.after(async () => {
    await server.close();
    await cleanupHome(home);
  });
  await seedSession(home, server.url);

  const run = await runCli(['likes', '--yes', ...cliArgs(server.url)], { home });
  assert.equal(run.code, 0, run.stderr);

  const events = jsonEvents(run);
  const done = events.at(-1);
  assert.equal(done.event, 'done');
  assert.equal(done.reason, 'empty');
  assert.equal(done.total, 30);
  assert.equal(done.mode, 'likes');

  assert.equal(server.state.likes, 0);
  assert.equal(server.state.removed, 30);
});

test('comments --yes --max 25 --batch 10 stops at max', async (t) => {
  const home = await makeHome();
  const server = await startMock({ comments: 45 });
  t.after(async () => {
    await server.close();
    await cleanupHome(home);
  });
  await seedSession(home, server.url);

  const run = await runCli(['comments', '--yes', '--max', '25', '--batch', '10', ...cliArgs(server.url)], { home });
  assert.equal(run.code, 0, run.stderr);

  const events = jsonEvents(run);
  const done = events.at(-1);
  assert.equal(done.event, 'done');
  assert.equal(done.reason, 'max');
  assert.ok(done.total >= 25 && done.total < 45, `total ${done.total} out of range`);

  assert.equal(server.state.removed, done.total);
  assert.equal(server.state.comments, 45 - done.total);
});

test('comments --dry-run selects but removes nothing', async (t) => {
  const home = await makeHome();
  const server = await startMock({ comments: 10 });
  t.after(async () => {
    await server.close();
    await cleanupHome(home);
  });
  await seedSession(home, server.url);

  const run = await runCli(['comments', '--dry-run', ...cliArgs(server.url)], { home });
  assert.equal(run.code, 0, run.stderr);

  const events = jsonEvents(run);
  const dryRun = events.find((e) => e.event === 'dry_run');
  assert.ok(dryRun, 'missing dry_run event');
  assert.equal(dryRun.mode, 'comments');
  assert.equal(dryRun.selected, 10);

  const done = events.at(-1);
  assert.equal(done.event, 'done');
  assert.equal(done.reason, 'dry_run');

  assert.equal(server.state.comments, 10);
  assert.equal(server.state.removalRequests, 0);
});

test('empty account finishes immediately with total 0', async (t) => {
  const home = await makeHome();
  const server = await startMock({ comments: 0 });
  t.after(async () => {
    await server.close();
    await cleanupHome(home);
  });
  await seedSession(home, server.url);

  const run = await runCli(['comments', '--yes', ...cliArgs(server.url)], { home });
  assert.equal(run.code, 0, run.stderr);

  const events = jsonEvents(run);
  const done = events.at(-1);
  assert.equal(done.event, 'done');
  assert.equal(done.reason, 'empty');
  assert.equal(done.total, 0);

  assert.equal(server.state.removalRequests, 0);
});

test('comments without --yes refuses on non-TTY stdin and exits 2', async (t) => {
  const home = await makeHome();
  const server = await startMock({ comments: 10 });
  t.after(async () => {
    await server.close();
    await cleanupHome(home);
  });
  await seedSession(home, server.url);

  const run = await runCli(['comments', ...cliArgs(server.url)], { home });
  assert.equal(run.code, 2, run.stderr);

  const events = jsonEvents(run);
  assert.ok(events.some((e) => e.event === 'error'), 'expected an error event');

  assert.equal(server.state.comments, 10);
  assert.equal(server.state.removalRequests, 0);
});

test('rate limit with --on-rate-limit stop exits 5 after limit', async (t) => {
  const home = await makeHome();
  const server = await startMock({ comments: 50, rateLimitAfter: 20 });
  t.after(async () => {
    await server.close();
    await cleanupHome(home);
  });
  await seedSession(home, server.url);

  const run = await runCli(
    ['comments', '--yes', '--batch', '10', '--on-rate-limit', 'stop', ...cliArgs(server.url)],
    { home },
  );
  assert.equal(run.code, 5, run.stderr);

  const events = jsonEvents(run);
  const rateLimited = events.find((e) => e.event === 'rate_limited');
  assert.ok(rateLimited, 'missing rate_limited event');
  assert.equal(rateLimited.action, 'stop');

  assert.equal(server.state.removed, 20);
  assert.equal(server.state.comments, 30);
});

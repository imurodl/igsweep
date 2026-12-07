import assert from 'node:assert/strict';
import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { beforeEach, test } from 'node:test';
import { UsageError, main, parseCliArgs } from '../../src/cli.js';

function capture({ isTTY = false } = {}) {
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  let out = '';
  let err = '';
  stdout.on('data', (chunk) => {
    out += chunk.toString();
  });
  stderr.on('data', (chunk) => {
    err += chunk.toString();
  });
  return {
    io: { stdin: { isTTY }, stdout, stderr },
    stdout: () => out,
    stderr: () => err,
  };
}

async function tempHome(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'instagram-clear-cli-'));
  const previous = process.env.INSTAGRAM_CLEAR_HOME;
  process.env.INSTAGRAM_CLEAR_HOME = dir;
  t.after(async () => {
    if (previous === undefined) {
      delete process.env.INSTAGRAM_CLEAR_HOME;
    } else {
      process.env.INSTAGRAM_CLEAR_HOME = previous;
    }
    await rm(dir, { recursive: true, force: true });
  });
  return dir;
}

beforeEach(() => {
  process.exitCode = 0;
});

test('parseCliArgs applies the documented defaults', () => {
  const options = parseCliArgs(['comments']);

  assert.equal(options.command, 'comments');
  assert.equal(options.subcommand, null);
  assert.equal(options.batch, 20);
  assert.equal(options.max, null);
  assert.equal(options.dryRun, false);
  assert.equal(options.yes, false);
  assert.equal(options.onRateLimit, 'stop');
  assert.equal(options.waitMinutes, 60);
  assert.equal(options.delayMs, 1000);
  assert.equal(options.timeoutMs, 30000);
  assert.equal(options.loginTimeoutMin, 10);
  assert.equal(options.headless, false);
  assert.equal(options.browser, 'chrome');
  assert.equal(options.profile, null);
  assert.equal(options.selectors, null);
  assert.equal(options.baseUrl, 'https://www.instagram.com');
  assert.equal(options.json, false);
});

test('parseCliArgs reads every option', () => {
  const options = parseCliArgs([
    'likes',
    '--batch', '5',
    '--max', '10',
    '--dry-run',
    '--yes',
    '--on-rate-limit', 'wait',
    '--wait-minutes', '1.5',
    '--delay-ms', '10',
    '--timeout-ms', '2000',
    '--login-timeout-min', '2.5',
    '--headless',
    '--browser', 'chromium',
    '--profile', '/tmp/igc-profile',
    '--selectors', '/tmp/igc-selectors.json',
    '--base-url', 'http://127.0.0.1:4010/',
    '--json',
  ]);

  assert.equal(options.command, 'likes');
  assert.equal(options.batch, 5);
  assert.equal(options.max, 10);
  assert.equal(options.dryRun, true);
  assert.equal(options.yes, true);
  assert.equal(options.onRateLimit, 'wait');
  assert.equal(options.waitMinutes, 1.5);
  assert.equal(options.delayMs, 10);
  assert.equal(options.timeoutMs, 2000);
  assert.equal(options.loginTimeoutMin, 2.5);
  assert.equal(options.headless, true);
  assert.equal(options.browser, 'chromium');
  assert.equal(options.profile, '/tmp/igc-profile');
  assert.equal(options.selectors, '/tmp/igc-selectors.json');
  assert.equal(options.baseUrl, 'http://127.0.0.1:4010');
  assert.equal(options.json, true);
});

test('bad values are usage errors', () => {
  const cases = [
    [['comments', '--batch', '0'], /--batch/],
    [['comments', '--batch', '101'], /--batch/],
    [['comments', '--batch', 'abc'], /--batch/],
    [['comments', '--max', '0'], /--max/],
    [['comments', '--max', '1.5'], /--max/],
    [['comments', '--on-rate-limit', 'pause'], /--on-rate-limit/],
    [['comments', '--browser', 'safari'], /--browser/],
    [['comments', '--wait-minutes', '-1'], /--wait-minutes/],
    [['comments', '--timeout-ms', 'soon'], /--timeout-ms/],
    [['comments', '--login-timeout-min', '-1'], /--login-timeout-min/],
    [['comments', '--base-url', 'not a url'], /--base-url/],
    [['comments', '--base-url', 'ftp://example.com'], /--base-url/],
    [['comments', '--nope'], /Unknown option/i],
    [[], /missing command/],
    [['clean'], /unknown command/],
    [['selectors'], /path, show, init/],
    [['selectors', 'nope'], /path, show, init/],
    [['comments', 'extra'], /unexpected argument/],
  ];

  for (const [argv, pattern] of cases) {
    assert.throws(() => parseCliArgs(argv), (error) => {
      assert.ok(error instanceof UsageError, `${argv.join(' ')} should throw UsageError`);
      assert.match(error.message, pattern);
      return true;
    });
  }
});

test('bad arguments exit with code 2 through main', async () => {
  const output = capture();
  await main(['comments', '--batch', '0'], output.io);

  assert.equal(process.exitCode, 2);
  assert.match(output.stderr(), /--batch/);
});

test('login --headless is a usage error', () => {
  assert.throws(() => parseCliArgs(['login', '--headless']), (error) => {
    assert.ok(error instanceof UsageError);
    assert.match(error.message, /headless/);
    return true;
  });
});

test('--help prints usage and exits 0', async () => {
  const output = capture();
  await main(['--help'], output.io);

  assert.equal(process.exitCode, 0);
  assert.match(output.stdout(), /^Usage: instagram-clear/);
  assert.equal(output.stderr(), '');
});

test('--version prints the package version and exits 0', async () => {
  const output = capture();
  await main(['--version'], output.io);

  assert.equal(process.exitCode, 0);
  assert.match(output.stdout().trim(), /^\d+\.\d+\.\d+$/);
  assert.equal(output.stderr(), '');
});

test('comments without --yes and without a TTY refuses with exit code 2', async (t) => {
  await tempHome(t);
  const output = capture({ isTTY: false });

  await main(['comments'], output.io);

  assert.equal(process.exitCode, 2);
  assert.match(output.stderr(), /confirmation/);
  assert.equal(output.stdout(), '');
});

test('comments --json without a TTY prints one JSON error event and exits 2', async (t) => {
  await tempHome(t);
  const output = capture({ isTTY: false });

  await main(['comments', '--json'], output.io);

  assert.equal(process.exitCode, 2);
  const lines = output.stdout().trim().split('\n');
  assert.equal(lines.length, 1);
  const event = JSON.parse(lines[0]);
  assert.equal(event.event, 'error');
  assert.equal(typeof event.time, 'string');
  assert.match(event.message, /confirmation/);
  assert.equal(output.stderr(), '');
});

test('login --headless exits 2 before launching a browser', async (t) => {
  await tempHome(t);
  const output = capture();

  await main(['login', '--headless'], output.io);

  assert.equal(process.exitCode, 2);
  assert.match(output.stderr(), /headless/);
});

test('selectors path prints the home override file', async (t) => {
  const home = await tempHome(t);
  const output = capture();

  await main(['selectors', 'path'], output.io);

  assert.equal(process.exitCode, 0);
  assert.equal(output.stdout().trim(), path.join(home, 'selectors.json'));
});

test('selectors show prints the merged config', async (t) => {
  await tempHome(t);
  const output = capture();

  await main(['selectors', 'show'], output.io);

  assert.equal(process.exitCode, 0);
  const selectors = JSON.parse(output.stdout());
  assert.equal(selectors.version, 1);
  assert.deepEqual(selectors.selectButton, { css: 'span', text: 'Select' });
});

test('selectors init writes the defaults once', async (t) => {
  const home = await tempHome(t);
  const file = path.join(home, 'selectors.json');
  const first = capture();

  await main(['selectors', 'init'], first.io);
  assert.equal(process.exitCode, 0);
  assert.match(first.stdout(), /Wrote/);
  await access(file);
  const written = JSON.parse(await readFile(file, 'utf8'));
  assert.equal(written.version, 1);

  const second = capture();
  await main(['selectors', 'init'], second.io);
  assert.equal(process.exitCode, 0);
  assert.match(second.stdout(), /already exists/);
});

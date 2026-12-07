import { readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { closeContext, getPage, isLoggedIn, launchBrowser } from './browser.js';
import { countMatches, runWipe } from './engine.js';
import { createEvents } from './events.js';
import { homeDir, profileDir, selectorsFile } from './paths.js';
import { DEFAULT_SELECTORS_PATH, SelectorConfigError, loadSelectors } from './selectors.js';
import { saveSnapshot } from './snapshot.js';

const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
export const TOOL_VERSION = packageJson.version;

const HELP = `Usage: instagram-clear <command> [options]

Commands:
  login                 open the browser so you can sign in, then close
  comments [options]    delete your own comments
  likes [options]       unlike everything you liked
  doctor [options]      check login and every page lookup; changes nothing
  selectors path        print the user selector override path
  selectors show        print the merged selector config
  selectors init        write the default selector config if missing

Options:
  --batch <n>                  items selected per round (default 20, 1-100)
  --max <n>                    stop after removing at least n items
  --dry-run                    select one round and stop without removing
  --yes                        skip the confirmation question
  --on-rate-limit <stop|wait>  what to do when Instagram refuses (default stop)
  --wait-minutes <n>           minutes to wait with wait (default 60)
  --delay-ms <n>               pause between UI steps (default 1000)
  --timeout-ms <n>             lookup timeout (default 30000)
  --login-timeout-min <n>      login wait (default 10)
  --headless                   run without a window
  --browser <chrome|chromium>  browser to launch (default chrome)
  --profile <dir>              browser profile folder
  --selectors <file>           extra selector override file, merged last
  --base-url <url>             site root (default https://www.instagram.com)
  --json                       print JSON events on stdout
  --help                       show this help
  --version                    show the version

Exit codes:
  0 ok
  1 error
  2 usage
  3 not_logged_in
  4 selector_failed
  5 rate_limited
`;

const PARSE_OPTIONS = {
  batch: { type: 'string' },
  max: { type: 'string' },
  'dry-run': { type: 'boolean' },
  yes: { type: 'boolean' },
  'on-rate-limit': { type: 'string' },
  'wait-minutes': { type: 'string' },
  'delay-ms': { type: 'string' },
  'timeout-ms': { type: 'string' },
  'login-timeout-min': { type: 'string' },
  headless: { type: 'boolean' },
  browser: { type: 'string' },
  profile: { type: 'string' },
  selectors: { type: 'string' },
  'base-url': { type: 'string' },
  json: { type: 'boolean' },
  help: { type: 'boolean' },
  version: { type: 'boolean' },
};

const COMMANDS = new Set(['login', 'comments', 'likes', 'doctor', 'selectors']);
const SELECTOR_COMMANDS = new Set(['path', 'show', 'init']);
const MODES = ['comments', 'likes'];

export class UsageError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UsageError';
  }
}

function integerValue(raw, flag, fallback, min, max) {
  if (raw === undefined) {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isInteger(value)) {
    throw new UsageError(`${flag} must be an integer, got "${raw}"`);
  }
  if (value < min || value > max) {
    throw new UsageError(`${flag} must be between ${min} and ${max}, got ${value}`);
  }
  return value;
}

function numberValue(raw, flag, fallback, min) {
  if (raw === undefined) {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isFinite(value) || value < min) {
    throw new UsageError(`${flag} must be a number greater than or equal to ${min}, got "${raw}"`);
  }
  return value;
}

function enumValue(raw, flag, fallback, allowed) {
  if (raw === undefined) {
    return fallback;
  }
  if (!allowed.includes(raw)) {
    throw new UsageError(`${flag} must be one of ${allowed.join(', ')}, got "${raw}"`);
  }
  return raw;
}

function baseUrlValue(raw) {
  if (raw === undefined) {
    return 'https://www.instagram.com';
  }
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new UsageError(`--base-url must be a valid URL, got "${raw}"`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new UsageError('--base-url must use http or https');
  }
  return url.href.replace(/\/+$/, '');
}

export function parseCliArgs(argv) {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      options: PARSE_OPTIONS,
      allowPositionals: true,
      strict: true,
    });
  } catch (error) {
    throw new UsageError(error.message);
  }

  const { values, positionals } = parsed;
  if (values.help) {
    return { help: true, version: false, json: Boolean(values.json) };
  }
  if (values.version) {
    return { help: false, version: true, json: Boolean(values.json) };
  }

  const command = positionals[0];
  const rest = positionals.slice(1);
  if (!command) {
    throw new UsageError('missing command');
  }
  if (!COMMANDS.has(command)) {
    throw new UsageError(`unknown command "${command}"`);
  }

  let subcommand = null;
  if (command === 'selectors') {
    subcommand = rest[0];
    if (!SELECTOR_COMMANDS.has(subcommand)) {
      throw new UsageError('selectors needs one of: path, show, init');
    }
    if (rest.length > 1) {
      throw new UsageError(`unexpected argument "${rest[1]}"`);
    }
  } else if (rest.length > 0) {
    throw new UsageError(`unexpected argument "${rest[0]}"`);
  }

  const batch = integerValue(values.batch, '--batch', 20, 1, 100);
  const max = values.max === undefined ? null : integerValue(values.max, '--max', null, 1, Number.MAX_SAFE_INTEGER);
  const dryRun = Boolean(values['dry-run']);
  const yes = Boolean(values.yes);
  const onRateLimit = enumValue(values['on-rate-limit'], '--on-rate-limit', 'stop', ['stop', 'wait']);
  const waitMinutes = numberValue(values['wait-minutes'], '--wait-minutes', 60, 0);
  const delayMs = integerValue(values['delay-ms'], '--delay-ms', 1000, 0, Number.MAX_SAFE_INTEGER);
  const timeoutMs = integerValue(values['timeout-ms'], '--timeout-ms', 30000, 0, Number.MAX_SAFE_INTEGER);
  const loginTimeoutMin = numberValue(values['login-timeout-min'], '--login-timeout-min', 10, 0);
  const headless = Boolean(values.headless);
  const browser = enumValue(values.browser, '--browser', 'chrome', ['chrome', 'chromium']);

  if (command === 'login' && headless) {
    throw new UsageError('login does not support --headless');
  }

  return {
    help: false,
    version: false,
    command,
    subcommand,
    batch,
    max,
    dryRun,
    yes,
    onRateLimit,
    waitMinutes,
    delayMs,
    timeoutMs,
    loginTimeoutMin,
    headless,
    browser,
    profile: values.profile ?? null,
    selectors: values.selectors ?? null,
    baseUrl: baseUrlValue(values['base-url']),
    json: Boolean(values.json),
  };
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function usageError(error, argv, { stdout, stderr }) {
  process.exitCode = 2;
  const message = error?.message ?? String(error);
  if (argv.includes('--json')) {
    stdout.write(`${JSON.stringify({ event: 'error', time: new Date().toISOString(), message })}\n`);
    return;
  }
  stderr.write(`instagram-clear: ${message}\n`);
  stderr.write('Run "instagram-clear --help" for usage.\n');
}

function urlPath(urlString) {
  try {
    return new URL(urlString).pathname;
  } catch {
    return '';
  }
}

async function confirmRemoval(mode, stdin, stderr) {
  const rl = readline.createInterface({ input: stdin, output: stderr });
  try {
    const answer = await rl.question(`This permanently removes your Instagram ${mode}. Continue? [y/N] `);
    const normalized = answer.trim().toLowerCase();
    return normalized === 'y' || normalized === 'yes';
  } finally {
    rl.close();
  }
}

let activeContext = null;
let sigintInstalled = false;

function installSigintHandler() {
  if (sigintInstalled) {
    return;
  }
  sigintInstalled = true;
  process.once('SIGINT', () => {
    const context = activeContext;
    activeContext = null;
    if (!context) {
      process.exit(130);
    }
    context.close().then(
      () => process.exit(130),
      () => process.exit(130),
    );
  });
}

async function openBrowser({ options, home }) {
  installSigintHandler();
  const profile = options.profile ? path.resolve(options.profile) : profileDir(home);
  const context = await launchBrowser({
    headless: options.headless,
    browser: options.browser,
    profileDir: profile,
  });
  activeContext = context;
  return context;
}

async function closeActiveContext(context) {
  await closeContext(context);
  if (activeContext === context) {
    activeContext = null;
  }
}

async function runSelectors({ options, home, stdout }) {
  const file = selectorsFile(home);

  if (options.subcommand === 'path') {
    stdout.write(`${file}\n`);
    return;
  }

  if (options.subcommand === 'init') {
    await mkdir(home, { recursive: true });
    try {
      await writeFile(file, readFileSync(DEFAULT_SELECTORS_PATH), { flag: 'wx' });
      stdout.write(`Wrote ${file}\n`);
    } catch (error) {
      if (error.code !== 'EEXIST') {
        throw error;
      }
      stdout.write(`Selector file already exists: ${file}\n`);
    }
    return;
  }

  const selectors = await loadSelectors({ home, selectorsFile: options.selectors });
  stdout.write(`${JSON.stringify(selectors, null, 2)}\n`);
}

async function runLogin({ options, home, events }) {
  const selectors = await loadSelectors({ home, selectorsFile: options.selectors });
  const context = await openBrowser({ options, home });

  try {
    if (await isLoggedIn(context, options.baseUrl, selectors.sessionCookie)) {
      events.emit('login_ok');
      return;
    }

    const page = await getPage(context);
    await page.goto(`${options.baseUrl}${selectors.paths.login}`, {
      waitUntil: 'domcontentloaded',
      timeout: options.timeoutMs,
    });

    const deadline = Date.now() + options.loginTimeoutMin * 60_000;
    while (Date.now() < deadline) {
      await sleep(1000);
      if (await isLoggedIn(context, options.baseUrl, selectors.sessionCookie)) {
        await sleep(3000);
        events.emit('login_ok');
        return;
      }
    }

    events.emit('not_logged_in');
    process.exitCode = 3;
  } finally {
    await closeActiveContext(context);
  }
}

function snapshotLookup(selectors, mode, key) {
  if (key === 'actionButton' || key === 'confirmButton') {
    return selectors[key][mode];
  }
  return selectors[key];
}

async function runWipeCommand({ options, home, stdin, stderr, events }) {
  const mode = options.command;
  if (!MODES.includes(mode)) {
    throw new Error(`unexpected wipe mode "${mode}"`);
  }

  if (!options.dryRun && !options.yes) {
    if (!stdin.isTTY) {
      throw new UsageError(`refusing to remove ${mode} without confirmation; rerun on a terminal or pass --yes`);
    }
    const accepted = await confirmRemoval(mode, stdin, stderr);
    if (!accepted) {
      throw new UsageError('confirmation declined');
    }
  }

  const selectors = await loadSelectors({ home, selectorsFile: options.selectors });
  const context = await openBrowser({ options, home });

  try {
    const page = await getPage(context);
    await page.goto(`${options.baseUrl}${selectors.paths[mode]}`, {
      waitUntil: 'domcontentloaded',
      timeout: options.timeoutMs,
    });

    const loggedIn = await isLoggedIn(context, options.baseUrl, selectors.sessionCookie);
    if (!loggedIn || !urlPath(page.url()).startsWith(selectors.paths[mode])) {
      events.emit('not_logged_in');
      process.exitCode = 3;
      return;
    }

    events.emit('start', { mode, batch: options.batch, dryRun: options.dryRun });

    const result = await runWipe(page, {
      mode,
      baseUrl: options.baseUrl,
      selectors,
      batch: options.batch,
      max: options.max,
      dryRun: options.dryRun,
      onRateLimit: options.onRateLimit,
      waitMinutes: options.waitMinutes,
      delayMs: options.delayMs,
      timeoutMs: options.timeoutMs,
      onEvent: ({ event, ...data }) => events.emit(event, data),
      saveSnapshot: async ({ key, step, message }) => saveSnapshot({
        page,
        home,
        mode,
        step,
        key,
        lookup: snapshotLookup(selectors, mode, key),
        message,
        selectorsVersion: selectors.version,
        toolVersion: TOOL_VERSION,
      }),
      sleep,
    });

    if (result.status === 'done') {
      events.emit('done', { mode, total: result.total, reason: result.reason });
      return;
    }
    if (result.status === 'selector_failed') {
      events.summary(`Stopped: selector "${result.key}" failed. Snapshot: ${result.snapshot ?? 'none'}.`);
      process.exitCode = 4;
      return;
    }
    if (result.status === 'rate_limited') {
      events.summary(`Stopped at ${result.total} removed: Instagram refused removals.`);
      process.exitCode = 5;
      return;
    }
    if (result.status === 'not_logged_in') {
      events.emit('not_logged_in');
      process.exitCode = 3;
      return;
    }
    throw new Error(`unexpected wipe status "${result.status}"`);
  } finally {
    await closeActiveContext(context);
  }
}

async function runDoctor({ options, home, events }) {
  const selectors = await loadSelectors({ home, selectorsFile: options.selectors });
  const context = await openBrowser({ options, home });

  try {
    const page = await getPage(context);
    const checks = [];
    let loggedIn = true;
    let unhealthy = false;
    let snapshot;

    for (const mode of MODES) {
      await page.goto(`${options.baseUrl}${selectors.paths[mode]}`, {
        waitUntil: 'domcontentloaded',
        timeout: options.timeoutMs,
      });

      if (!(await isLoggedIn(context, options.baseUrl, selectors.sessionCookie))
        || !urlPath(page.url()).startsWith(selectors.paths[mode])) {
        loggedIn = false;
        break;
      }

      for (let wait = 0; wait < 3; wait += 1) {
        await sleep(options.delayMs);
      }

      const selectCount = await countMatches(page, selectors.selectButton);
      checks.push({ page: mode, key: 'selectButton', ok: selectCount > 0, count: selectCount });

      let emptyMatched = false;
      for (let index = 0; index < selectors.emptyState[mode].length; index += 1) {
        const count = await countMatches(page, selectors.emptyState[mode][index]);
        if (count > 0) {
          emptyMatched = true;
        }
        checks.push({ page: mode, key: `emptyState[${index}]`, ok: count > 0, count });
      }

      const checkboxCount = await countMatches(page, selectors.itemCheckbox);
      checks.push({ page: mode, key: 'itemCheckbox', ok: true, count: checkboxCount });

      if (selectCount === 0 && !emptyMatched) {
        unhealthy = true;
        if (!snapshot) {
          snapshot = await saveSnapshot({
            page,
            home,
            mode,
            step: 'doctor',
            key: 'selectButton',
            lookup: selectors.selectButton,
            message: `doctor found neither selectButton nor an empty state on the ${mode} page`,
            selectorsVersion: selectors.version,
            toolVersion: TOOL_VERSION,
          });
        }
      }
    }

    const ok = loggedIn && !unhealthy;
    events.emit('doctor', {
      loggedIn,
      ok,
      checks,
      ...(snapshot ? { snapshot } : {}),
    });

    if (!loggedIn) {
      process.exitCode = 3;
      return;
    }
    if (!ok) {
      process.exitCode = 4;
    }
  } finally {
    await closeActiveContext(context);
  }
}

export async function main(argv, io = {}) {
  const stdin = io.stdin ?? process.stdin;
  const stdout = io.stdout ?? process.stdout;
  const stderr = io.stderr ?? process.stderr;

  process.exitCode = 0;

  let options;
  try {
    options = parseCliArgs(argv);
  } catch (error) {
    usageError(error, argv, { stdout, stderr });
    return;
  }

  if (options.help) {
    stdout.write(HELP);
    return;
  }
  if (options.version) {
    stdout.write(`${TOOL_VERSION}\n`);
    return;
  }

  const home = homeDir();
  const events = createEvents({ json: options.json, home, stdout, stderr });
  const context = { options, home, stdin, stdout, stderr, events };

  try {
    if (options.command === 'selectors') {
      await runSelectors(context);
      return;
    }
    if (options.command === 'login') {
      await runLogin(context);
      return;
    }
    if (options.command === 'doctor') {
      await runDoctor(context);
      return;
    }
    await runWipeCommand(context);
  } catch (error) {
    const code = error instanceof UsageError || error instanceof SelectorConfigError
      ? 2
      : (error.exitCode ?? 1);
    process.exitCode = code;
    events.emit('error', { message: error.message });
  }
}

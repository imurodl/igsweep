import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startMockServer } from '../mock/server.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const CLI_BIN = path.join(ROOT, 'bin', 'instagram-clear.js');

export function cliArgs(baseUrl, extra = []) {
  return [
    '--browser', 'chromium',
    '--headless',
    '--base-url', baseUrl,
    '--json',
    '--delay-ms', '50',
    '--timeout-ms', '4000',
    ...extra,
  ];
}

export async function makeHome() {
  return mkdtemp(path.join(tmpdir(), 'instagram-clear-e2e-'));
}

export async function cleanupHome(home) {
  await rm(home, { recursive: true, force: true });
}

export function startMock(options = {}) {
  return startMockServer({ renderDelayMs: 30, ...options });
}

export async function seedSession(home, baseUrl) {
  const context = await chromium.launchPersistentContext(path.join(home, 'profile'), { headless: true });
  try {
    await context.addCookies([{
      name: 'sessionid',
      value: 'mock-session',
      url: baseUrl,
      expires: Math.floor(Date.now() / 1000) + 86400,
    }]);
  } finally {
    await context.close();
  }
}

export async function runCli(args, { home, timeoutMs = 120000 } = {}) {
  const child = spawn(process.execPath, [CLI_BIN, ...args], {
    env: { ...process.env, INSTAGRAM_CLEAR_HOME: home },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  child.stdin.end();

  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });

  const code = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`instagram-clear did not exit within ${timeoutMs}ms`));
    }, timeoutMs);
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (exitCode) => {
      clearTimeout(timer);
      resolve(exitCode);
    });
  });

  return { code, stdout, stderr };
}

export function jsonEvents(run) {
  const events = [];
  for (const line of run.stdout.split('\n')) {
    if (line.trim() === '') {
      continue;
    }
    events.push(JSON.parse(line));
  }
  return events;
}

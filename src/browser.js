import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

export class BrowserLaunchError extends Error {
  constructor(message, cause) {
    super(message, { cause });
    this.name = 'BrowserLaunchError';
    this.exitCode = 1;
  }
}

export async function launchBrowser({
  headless = false,
  browser = 'chrome',
  profileDir,
  viewport = { width: 1280, height: 900 },
} = {}) {
  await mkdir(profileDir, { recursive: true });

  const options = { headless, viewport };
  if (browser === 'chrome') {
    options.channel = 'chrome';
  }

  try {
    return await chromium.launchPersistentContext(profileDir, options);
  } catch (error) {
    const detail = error?.message ?? String(error);
    if (browser === 'chrome') {
      throw new BrowserLaunchError(
        `could not launch Google Chrome: ${detail}\nTry --browser chromium, or run "npx playwright install chromium".`,
        error,
      );
    }
    throw new BrowserLaunchError(
      `could not launch Chromium: ${detail}\nRun "npx playwright install chromium" and try again.`,
      error,
    );
  }
}

export function getPage(context) {
  const pages = context.pages();
  return pages.length > 0 ? pages[0] : context.newPage();
}

export async function isLoggedIn(context, baseUrl, cookieName) {
  if (!baseUrl || !cookieName) {
    return false;
  }
  try {
    const cookies = await context.cookies(baseUrl);
    return cookies.some((cookie) => cookie.name === cookieName && typeof cookie.value === 'string' && cookie.value !== '');
  } catch {
    return false;
  }
}

export async function closeContext(context) {
  if (!context) {
    return;
  }
  try {
    await context.close();
  } catch {
    // The browser may already be gone after a crash or Ctrl-C.
  }
}

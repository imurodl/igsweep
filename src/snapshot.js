import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { snapshotDir, snapshotStamp } from './paths.js';

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

export async function saveSnapshot({
  page,
  home,
  mode,
  step,
  key,
  lookup,
  message,
  selectorsVersion,
  toolVersion,
  now = new Date(),
}) {
  const dir = snapshotDir(home, snapshotStamp(now));
  await mkdir(dir, { recursive: true });

  const captureErrors = [];
  let url = '';
  try {
    url = page.url();
  } catch (error) {
    captureErrors.push({ part: 'url', message: errorMessage(error) });
  }

  try {
    const html = await page.content();
    await writeFile(path.join(dir, 'page.html'), html, 'utf8');
  } catch (error) {
    captureErrors.push({ part: 'html', message: errorMessage(error) });
  }

  try {
    await page.screenshot({ path: path.join(dir, 'screenshot.png'), fullPage: true });
  } catch (error) {
    captureErrors.push({ part: 'screenshot', message: errorMessage(error) });
  }

  const report = {
    time: now.toISOString(),
    url,
    mode,
    step,
    key,
    lookup,
    message,
    selectorsVersion,
    toolVersion,
  };
  if (captureErrors.length > 0) {
    report.captureErrors = captureErrors;
  }

  await writeFile(path.join(dir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  return dir;
}

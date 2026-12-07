import os from 'node:os';
import path from 'node:path';

export function homeDir(env = process.env) {
  const override = env.INSTAGRAM_CLEAR_HOME;
  if (typeof override === 'string' && override.trim() !== '') {
    return path.resolve(override);
  }
  return path.join(os.homedir(), '.instagram-clear');
}

export function profileDir(home = homeDir()) {
  return path.join(home, 'profile');
}

export function selectorsFile(home = homeDir()) {
  return path.join(home, 'selectors.json');
}

export function snapshotsDir(home = homeDir()) {
  return path.join(home, 'snapshots');
}

export function snapshotStamp(now = new Date()) {
  return now.toISOString().replaceAll(':', '-').replaceAll('.', '-');
}

export function snapshotDir(home, stamp) {
  return path.join(home, 'snapshots', stamp);
}

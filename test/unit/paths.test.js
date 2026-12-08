import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  homeDir,
  profileDir,
  selectorsFile,
  snapshotDir,
  snapshotStamp,
} from '../../src/paths.js';

test('IGSWEEP_HOME overrides the default home', () => {
  assert.equal(homeDir({ IGSWEEP_HOME: '/tmp/igc-home' }), '/tmp/igc-home');
  assert.equal(homeDir({ IGSWEEP_HOME: '' }), path.join(os.homedir(), '.igsweep'));
  assert.equal(homeDir({}), path.join(os.homedir(), '.igsweep'));
});

test('data locations sit under the home directory', () => {
  const home = '/tmp/igc-home';
  assert.equal(profileDir(home), '/tmp/igc-home/profile');
  assert.equal(selectorsFile(home), '/tmp/igc-home/selectors.json');
  assert.equal(snapshotDir(home, 'stamp'), '/tmp/igc-home/snapshots/stamp');
});

test('snapshotStamp formats an ISO time with dashes', () => {
  const stamp = snapshotStamp(new Date('2026-12-08T10:15:30.123Z'));
  assert.equal(stamp, '2026-12-08T10-15-30-123Z');
});

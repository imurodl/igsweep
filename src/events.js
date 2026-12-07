import { selectorsFile } from './paths.js';

function plural(count, word) {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

export function createEvents({
  json = false,
  home = '',
  stdout = process.stdout,
  stderr = process.stderr,
} = {}) {
  let dryRunSelected = 0;
  let dryRunMode = 'comments';

  function write(stream, text) {
    stream.write(text.endsWith('\n') ? text : `${text}\n`);
  }

  function log(text) {
    for (const line of String(text).split('\n')) {
      write(stderr, `instagram-clear: ${line}`);
    }
  }

  function summary(text) {
    if (!json) {
      write(stdout, text);
    }
  }

  function emit(event, data = {}) {
    if (json) {
      write(stdout, JSON.stringify({ event, time: new Date().toISOString(), ...data }));
      return;
    }

    switch (event) {
      case 'start':
        log(`starting ${data.mode} (batch ${data.batch}${data.dryRun ? ', dry run' : ''})`);
        break;
      case 'batch':
        log(`removed ${plural(data.removed, 'item')} this round, ${plural(data.total, 'item')} total`);
        break;
      case 'rate_limited':
        if (data.action === 'wait') {
          log(`Instagram refused removals; waiting before retrying (${plural(data.total, 'item')} removed so far)`);
        } else {
          log(`Instagram refused removals; stopping at ${plural(data.total, 'item')}`);
        }
        break;
      case 'selector_failed': {
        log(`selector "${data.key}" did not match at step "${data.step}"`);
        if (data.snapshot) {
          log(`snapshot saved to ${data.snapshot}`);
        } else {
          log('no snapshot could be saved');
        }
        if (home) {
          log(`fix the lookup in ${selectorsFile(home)} (run "instagram-clear selectors init" first), then run the command again`);
        } else {
          log('fix the lookup in your selectors override file (run "instagram-clear selectors init" first), then run the command again');
        }
        break;
      }
      case 'not_logged_in':
        summary('Not logged in. Run "instagram-clear login" and try again.');
        break;
      case 'dry_run':
        dryRunSelected = data.selected;
        dryRunMode = data.mode;
        log(`dry run: selected ${plural(data.selected, 'item')}; nothing removed`);
        break;
      case 'done':
        if (data.reason === 'dry_run') {
          summary(`Dry run: ${plural(dryRunSelected, dryRunMode === 'likes' ? 'like' : 'comment')} would be removed.`);
        } else if (data.reason === 'max') {
          summary(`Done: ${plural(data.total, data.mode === 'likes' ? 'like' : 'comment')} removed, --max reached.`);
        } else {
          summary(`Done: ${plural(data.total, data.mode === 'likes' ? 'like' : 'comment')} removed, nothing left.`);
        }
        break;
      case 'login_ok':
        summary('Logged in.');
        break;
      case 'doctor': {
        for (const check of data.checks ?? []) {
          log(`${check.page} ${check.key}: ${plural(check.count ?? 0, 'match')}`);
        }
        if (!data.loggedIn) {
          summary('Doctor: not logged in.');
        } else if (data.ok) {
          summary('Doctor: OK.');
        } else {
          summary(data.snapshot ? `Doctor: unhealthy page. Snapshot: ${data.snapshot}` : 'Doctor: unhealthy page.');
        }
        break;
      }
      case 'error':
        log(data.message ?? 'unknown error');
        break;
      default:
        log(`${event}: ${JSON.stringify(data)}`);
        break;
    }
  }

  return { emit, summary };
}

# instagram-clear

`instagram-clear` removes your own Instagram comments or likes in bulk. It works in a real browser window on Instagram's own "Your activity" pages.

## Warning

Removal is permanent. Removed comments and likes cannot be restored.

Instagram's terms of service do not allow automation. Use this only on your own account. You use it at your own risk.

This project is not affiliated with Instagram or Meta.

## Install

You need Node.js 20 or newer.

```sh
npm install -g instagram-clear
```

Or run it without a permanent install:

```sh
npx instagram-clear
```

The default `--browser chrome` setting uses installed Google Chrome. `--browser chromium` uses Playwright's bundled Chromium.

### Running from a clone

In a cloned checkout:

```sh
npm install
node bin/instagram-clear.js login
```

To run any other `instagram-clear` command from the clone, replace `instagram-clear` with `node bin/instagram-clear.js`. Or install the checkout itself globally first.

## Quick start

### 1. Sign in

```sh
instagram-clear login
```

A browser window opens. Sign in to Instagram yourself. The tool does not read your password. When the session is found, the window closes. If you are already signed in, it closes right away.

### 2. Check that it works

```sh
instagram-clear doctor
```

`doctor` checks login and every lookup on both pages. It changes nothing.

### 3. Try one round without removing anything

```sh
instagram-clear comments --dry-run
```

This selects items in one round, up to `--batch`. It reports how many it would remove. It never presses the remove button.

### 4. Remove comments

```sh
instagram-clear comments
```

This permanently deletes your comments. On a terminal it asks:

```text
This permanently removes your Instagram comments. Continue? [y/N]
```

Answer `y` to continue. `--yes` skips that question.

### 5. Remove likes

```sh
instagram-clear likes
```

This permanently removes your likes. On a terminal it asks:

```text
This permanently removes your Instagram likes. Continue? [y/N]
```

Answer `y` to continue. `--yes` skips that question.

You can try `instagram-clear likes --dry-run` first.

## Options

| Flag | Default | Applies to | Meaning |
| --- | --- | --- | --- |
| `--batch <n>` | 20 | comments, likes | items selected per round, 1 to 100 |
| `--max <n>` | none | comments, likes | stop after removing at least n items |
| `--dry-run` | off | comments, likes | do one round up to selecting items, report how many, never press the remove button |
| `--yes` | off | comments, likes | skip the confirmation question |
| `--on-rate-limit <stop\|wait>` | stop | comments, likes | what to do when Instagram refuses removals |
| `--wait-minutes <n>` | 60 | comments, likes | with `wait`: sleep n minutes (plus or minus 10 percent, random), reload, continue |
| `--delay-ms <n>` | 1000 | comments, likes, doctor | pause between UI steps |
| `--timeout-ms <n>` | 30000 | all browser commands | how long to wait for a lookup before it counts as failed |
| `--login-timeout-min <n>` | 10 | login | how long to wait for the user to sign in |
| `--headless` | off | all browser commands | run without a window |
| `--browser <chrome\|chromium>` | chrome | all browser commands | `chrome` uses installed Google Chrome; `chromium` uses Playwright's bundled Chromium |
| `--profile <dir>` | `<home>/profile` | all browser commands | browser profile folder |
| `--selectors <file>` | none | all browser commands | an extra override file, merged last |
| `--base-url <url>` | `https://www.instagram.com` | all browser commands | site root; tests point this at a local mock |
| `--json` | off | all | print one JSON object per line on stdout instead of human text |

### Confirmation

Removal cannot be undone. `comments` and `likes` ask on a terminal before removing anything. Without `--yes`, and without a terminal on stdin, they refuse with exit code 2. `--dry-run` never asks. `--dry-run` never presses the remove button. Without `--dry-run`, `--yes` means you have already confirmed. `--yes` does not reduce what is removed.

### Commands

```text
instagram-clear login
instagram-clear comments [options]
instagram-clear likes [options]
instagram-clear doctor [options]
instagram-clear selectors path
instagram-clear selectors show
instagram-clear selectors init
instagram-clear --help
instagram-clear --version
```

`selectors path` prints the path of the user override file. `selectors show` prints the merged selector config as JSON. `selectors init` writes the defaults to the user override file if it does not exist.

`login` with `--headless` is a usage error.

## Output

In human mode, progress lines go to stderr, prefixed `instagram-clear: `. The final summary line goes to stdout.

With `--json`, stdout carries only JSON lines, one event each. Nothing else is written to stdout. Every event has `event` and `time` (ISO string). Events:

```json
{"event":"start","mode":"comments","batch":20,"dryRun":false}
{"event":"batch","mode":"comments","selected":20,"removed":20,"total":40}
{"event":"rate_limited","total":40,"action":"stop"}
{"event":"selector_failed","key":"selectButton","step":"select","snapshot":"/abs/path/to/snapshot/dir"}
{"event":"not_logged_in"}
{"event":"dry_run","mode":"comments","selected":20}
{"event":"done","mode":"comments","total":40,"reason":"empty"}
{"event":"login_ok"}
{"event":"doctor","loggedIn":true,"ok":true,"checks":[{"page":"comments","key":"selectButton","ok":true,"count":1},{"page":"comments","key":"emptyState[0]","ok":false,"count":0}]}
{"event":"error","message":"..."}
```

`rate_limited.action` is `stop` or `wait`. `done.reason` is `empty`, `max`, or `dry_run`. `done` reason `empty` means nothing was left; `max` means `--max` was reached; `dry_run` means a dry run finished.

## Exit codes

| Code | Name | When |
| --- | --- | --- |
| 0 | ok | finished: nothing left, `--max` reached, dry run done, doctor all good, login succeeded |
| 1 | error | unexpected failure |
| 2 | usage | bad arguments, or confirmation missing or declined |
| 3 | not_logged_in | the profile has no Instagram session, or login timed out; run `instagram-clear login` |
| 4 | selector_failed | a lookup found nothing within the timeout; a snapshot was saved |
| 5 | rate_limited | Instagram refused removals and `--on-rate-limit` is `stop` |

Ctrl-C (SIGINT) closes the browser and exits with code 130.

Bad selector config is a usage error (exit code 2) that names the bad key. A missing key, a lookup without a string `css`, or an unknown `version` is rejected. The shipped config uses `version` 1.

## How the selector file works

All page lookups live in JSON, not in code. The shipped defaults are in `src/selectors.default.json`.

Overrides are read in this order, merged last wins:

1. shipped defaults
2. `<home>/selectors.json`, if present
3. `--selectors <file>`, if given

Merge is a deep merge of plain objects. Arrays and lookup leaves are replaced whole. Only keys you change need to be present. `selectors init` writes a full copy of the defaults; you can instead keep a small file with only the keys you override. `selectors show` prints the final merged config.

A lookup is:

```json
{ "css": "string", "text": "optional", "contains": "optional" }
```

- `css` alone: every element matching the CSS selector.
- with `text`: only elements whose `innerText`, trimmed, equals `text` exactly (case sensitive).
- with `contains`: only elements whose `innerText` includes the string.

The shipped `text` values are Instagram's English UI. Non-English accounts work by overriding `text` values. Keep `css` unless Instagram changed it.

Main lookup keys are `selectButton`, `itemCheckbox`, `actionButton.comments`, `actionButton.likes`, `confirmButton.comments`, `confirmButton.likes`, `emptyState.comments`, `emptyState.likes`, `errorDialog`, and `errorDialogOk`. `emptyState.comments` and `emptyState.likes` are arrays of lookups; overriding them replaces the whole array. `selectButton`, `itemCheckbox`, `errorDialog`, and `errorDialogOk` are single lookups. `paths.login`, `paths.comments`, `paths.likes`, `sessionCookie`, `version`, `actionButton`, and `confirmButton` are also part of the merged config.

## Repairing after Instagram changes its page

Instagram changes its page from time to time. When a lookup finds nothing within `--timeout-ms`, the tool exits with code 4 (`selector_failed`) and saves a snapshot folder.

The `selector_failed` event names:

- `key`: which lookup failed, for example `selectButton`, `itemCheckbox`, `actionButton`, or `confirmButton`
- `step`: which step failed, for example `select`, `pick`, `remove`, or `confirm`
- `snapshot`: absolute path to the snapshot folder

The snapshot folder contains:

- `page.html`: the page HTML
- `screenshot.png`: a full-page screenshot
- `report.json`: `{ time, url, mode, step, key, lookup, message, selectorsVersion, toolVersion }`

`lookup` is the lookup object that failed. If screenshot or HTML capture itself failed, `report.json` is still written and records the capture error in `captureErrors: [{ part, message }]`.

In human mode, the message after a selector failure names the snapshot folder and failed key. It says to fix the lookup in `<home>/selectors.json`, run `instagram-clear selectors init` first, and run the command again.

The fix is to edit one JSON lookup in the user override file. Do not edit code. Find `<home>/selectors.json`. Print its path:

```sh
instagram-clear selectors path
```

If it does not exist, run:

```sh
instagram-clear selectors init
```

Then change only the keys that Instagram changed. `<home>` is `~/.instagram-clear`, or `INSTAGRAM_CLEAR_HOME` if that environment variable is set.

### Worked example

Suppose Instagram renames the `Select` button to `Choose`. The shipped `selectButton` lookup is:

```json
{ "css": "span", "text": "Select" }
```

Create `<home>/selectors.json`, or add this key to it:

```json
{
  "selectButton": {
    "css": "span",
    "text": "Choose"
  }
}
```

Only `selectButton` needs to be present. Everything else comes from the defaults because the file is merged over them. Only `text` changed here. Repeat `css` because the `selectButton` lookup object replaces whole. Other keys are untouched. If `selectors init` already wrote the full defaults, changing only the `selectButton.text` value works too.

Check the merged file:

```sh
instagram-clear selectors show
```

Verify:

```sh
instagram-clear doctor
instagram-clear comments --dry-run
```

Use `instagram-clear likes --dry-run` when `report.json` says `"mode": "likes"`. If verification passes, run the original command again. Non-dry runs need your explicit go-ahead; `--yes` only then.

### What to inspect in the snapshot

1. Read `report.json`. Note `key`, `step`, `lookup`, `mode`, `url`, and `message`.
2. Open `screenshot.png` and `page.html`.
3. Find the element that now plays the failed role.
4. Choose a `css` selector. Change `text`, `contains`, or `css` as needed.

Common engine keys:

| Key | Step | Role |
| --- | --- | --- |
| `selectButton` | `select` | button that enters select mode |
| `itemCheckbox` | `pick` | checkbox for one item |
| `actionButton` | `remove` | button that starts removal; `actionButton.comments` or `actionButton.likes` |
| `confirmButton` | `confirm` | button that confirms removal; `confirmButton.comments` or `confirmButton.likes` |

Snapshot files contain your own private page content. They should not be shared publicly. Do not upload or paste them anywhere outside your session.

## Using it from an agent

There are two ways to run it:

1. Run the commands yourself.
2. Tell a coding agent that can run shell commands to read `skill/SKILL.md` and follow it.

Example request:

```text
Read skill/SKILL.md and follow it. First check login and run a dry run. Ask me before removing anything permanent.
```

The agent never handles your credentials. You sign in yourself with `instagram-clear login`. The agent always gets your explicit go-ahead before a non-dry run; only then it passes `--yes`. `comments --dry-run` and `likes --dry-run` need no `--yes`.

Agents should run `instagram-clear doctor --json`, `instagram-clear comments --dry-run --json`, `instagram-clear likes --dry-run --json`, `instagram-clear comments --json --yes`, and `instagram-clear likes --json --yes`. The `comments --json --yes` and `likes --json --yes` forms are only for after explicit approval.

## Rate limits

Instagram can refuse removals. The tool watches Instagram's error dialog.

Default `--on-rate-limit stop`: the tool stops with exit code 5 (`rate_limited`). The round that hit the limit is not added to `total`. Do not retry faster.

`--on-rate-limit wait`: sleep `--wait-minutes` minutes, scaled by a random factor between 0.9 and 1.1, reload, and continue. The default wait is 60 minutes. A rate-limited round adds nothing. Example:

```sh
instagram-clear comments --on-rate-limit wait --wait-minutes 60
```

Running that example starts a real removal after confirmation. `--dry-run` would stop before removing anything; it would not test rate-limit recovery.

If you see `rate_limited`, wait before resuming. Do not launch repeated retries.

## Non-English accounts

Instagram's shipped lookups are for English UI. Copy `src/selectors.default.json`, or run `instagram-clear selectors init`, then override `text` values with the labels shown in your Instagram language. Keep `css` unchanged unless Instagram also changed the element. `contains` can match a stable substring where supported. Validation errors name the bad key.

## Where data is stored

Default home: `~/.instagram-clear`. `INSTAGRAM_CLEAR_HOME` overrides it. `<home>` in this README means that directory.

```text
<home>/profile/            browser profile (holds the Instagram login)
<home>/selectors.json      optional user overrides, merged over the defaults
<home>/snapshots/<stamp>/  failure snapshots
```

Snapshot `<stamp>` names look like `2026-12-08T10-15-30-123Z`. Snapshot `page.html`, `screenshot.png`, `report.json`, `url`, and other report fields can contain your own private page content. Snapshots contain your own page content and should not be shared publicly. Do not upload or paste them anywhere outside your session.

`--profile <dir>` chooses another browser profile folder. `--selectors <file>` merges an extra override file last. `--base-url <url>` changes the site root. `--headless` runs without a window, except `login`, which rejects `--headless`.

## Troubleshooting

- **Exit 3, not logged in.** Run `instagram-clear login`. Check `instagram-clear doctor`. The profile may have no Instagram session, or login timed out. Adjust `--login-timeout-min`. `INSTAGRAM_CLEAR_HOME`, `--profile`, and `--base-url` choose which profile and site are used.
- **Exit 4, selector failed.** Read the snapshot, then follow the repair steps above. Check `instagram-clear selectors show`. Check `--timeout-ms`. Check that Instagram is showing its English UI, or override `text`. Do not edit code.
- **Exit 5, rate limited.** Stop. Do not retry faster. Wait. Optionally re-run with `instagram-clear comments --on-rate-limit wait --wait-minutes 60`. Keep `--dry-run` for checks that should not remove anything.
- **Exit 2, usage.** Check flags and values. Check selector JSON; bad keys are named. Confirmation missing or declined exits 2. Answer `y`, or pass `--yes` only after explicit approval. Without `--yes`, no terminal on stdin causes refusal. `--dry-run` never asks. `login --headless` is not allowed.
- **Exit 1, error.** Read the `error` event or message. If `--browser chrome` cannot launch because Chrome is not installed, try `--browser chromium`. For Playwright's bundled Chromium, run `npx playwright install chromium`. Then re-run your command.
- **Ctrl-C.** The browser closes. The command exits 130. Check `doctor` before resuming.
- **Non-English.** Override `text` values. See above.
- **Clone checkout.** Run `npm install`. Use `node bin/instagram-clear.js` in place of `instagram-clear`.

## Credit

Inspired by `kennethkn/instagram-activities-wipe` (MIT), https://github.com/kennethkn/instagram-activities-wipe .

This project is a new implementation, not a fork.

## License

MIT. See `LICENSE`.

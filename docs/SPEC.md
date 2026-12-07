# instagram-clear: build spec

This file is the contract between the parts of the project. If you are implementing one part, follow the names, paths, flags, exit codes and DOM shapes here exactly, because another part is being written against the same text at the same time.

## What it is

A command-line tool that removes the signed-in user's own Instagram comments and likes in bulk, by driving Instagram's own "Your activity" web pages in a real browser window. It is built so that any coding agent that can run shell commands can operate and repair it, and so that a person can use it with no agent at all.

It replaces a Selenium script (`kennethkn/instagram-activities-wipe`, MIT) that broke when Instagram changed its page. The three ideas that make this tool better:

1. No ChromeDriver, no Selenium, no copied browser profile. Playwright opens its own browser window with its own profile folder; the user signs in once on Instagram's real login page.
2. Every page lookup lives in one JSON file, not in code. When Instagram changes its page, only that file needs editing.
3. When a lookup fails, the tool stops with a distinct exit code and saves a snapshot of the page (HTML, screenshot, report), so an agent or a person can see what changed and fix the JSON.

## Stack and rules

- Node.js >= 20, ES modules, plain JavaScript. No TypeScript, no build step.
- One runtime dependency: `playwright` (already installed, version 1.65.x). No other npm packages, including dev dependencies. Parse arguments with `node:util` `parseArgs`. Tests use `node:test` and `node:assert/strict`.
- Check the installed Playwright API in `node_modules/playwright-core/types/types.d.ts` instead of guessing.
- No comments that restate the code, no emojis anywhere, no telemetry, no network calls other than the browser visiting the base URL.
- `package.json`, `.gitignore` and `node_modules` already exist. Do not add dependencies or change the `bin`, `scripts` or `type` fields.

## File ownership

| Path | Owner |
| --- | --- |
| `bin/instagram-clear.js`, `src/**`, `test/unit/**` | core agent |
| `test/mock/**` | mock-site agent |
| `README.md`, `LICENSE`, `skill/SKILL.md` | docs agent |
| `test/e2e/**` | written later, after the first three are done |

Only touch files you own. Do not run `git commit`.

## Source layout (core agent)

```
bin/instagram-clear.js   shebang entry; imports src/cli.js and calls main(process.argv.slice(2))
src/cli.js               export async function main(argv): parses args, dispatches, sets process.exitCode
src/paths.js             data directory locations
src/selectors.js         load, merge and validate the selector config
src/selectors.default.json   the shipped lookups (exact content below)
src/browser.js           launch the persistent browser context
src/engine.js            the wipe loop; no process.exit, no argument parsing, no console output
src/snapshot.js          save a failure snapshot
src/events.js            the event emitter used for human logs and --json output
```

`src/engine.js` must be usable as a library: it receives a Playwright `page` and options and reports through a callback. Everything that prints or exits lives in `src/cli.js`.

## Data directory

Default `~/.instagram-clear`. The environment variable `INSTAGRAM_CLEAR_HOME` overrides it (tests rely on this).

```
<home>/profile/            browser profile (holds the Instagram login)
<home>/selectors.json      optional user overrides, merged over the defaults
<home>/snapshots/<stamp>/  failure snapshots; <stamp> like 2026-12-08T10-15-30-123Z
```

## Commands

```
instagram-clear login                 open the browser so the user can sign in, then close
instagram-clear comments [options]    delete the user's comments
instagram-clear likes [options]       unlike everything the user liked
instagram-clear doctor [options]      check login and every lookup on both pages; changes nothing
instagram-clear selectors path        print the path of the user override file
instagram-clear selectors show        print the merged selector config as JSON
instagram-clear selectors init        write the defaults to the user override file if it does not exist
instagram-clear --help | --version
```

### Options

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
| `--browser <chrome\|chromium>` | chrome | all browser commands | `chrome` uses installed Google Chrome (`channel: 'chrome'`); `chromium` uses Playwright's bundled Chromium |
| `--profile <dir>` | `<home>/profile` | all browser commands | browser profile folder |
| `--selectors <file>` | none | all browser commands | an extra override file, merged last |
| `--base-url <url>` | `https://www.instagram.com` | all browser commands | site root; tests point this at a local mock |
| `--json` | off | all | print one JSON object per line on stdout instead of human text |

Removal cannot be undone, so `comments` and `likes` ask `This permanently removes your Instagram <comments|likes>. Continue? [y/N]` on a terminal. Without `--yes` and without a terminal on stdin they refuse with exit code 2. `--dry-run` never asks.

### Exit codes

| Code | Name | When |
| --- | --- | --- |
| 0 | ok | finished: nothing left, `--max` reached, dry run done, doctor all good, login succeeded |
| 1 | error | unexpected failure |
| 2 | usage | bad arguments, or confirmation missing or declined |
| 3 | not_logged_in | the profile has no Instagram session, or login timed out; run `instagram-clear login` |
| 4 | selector_failed | a lookup found nothing within the timeout; a snapshot was saved |
| 5 | rate_limited | Instagram refused removals and `--on-rate-limit` is `stop` |

### Output

Human mode: progress lines go to stderr, prefixed `instagram-clear: `. The final summary line goes to stdout.

`--json` mode: stdout carries only JSON lines, one event each, every one with `event` and `time` (ISO string). Nothing else is written to stdout. Events:

```
{"event":"start","mode":"comments","batch":20,"dryRun":false}
{"event":"batch","mode":"comments","selected":20,"removed":20,"total":40}
{"event":"rate_limited","total":40,"action":"stop"}          action is "stop" or "wait"
{"event":"selector_failed","key":"selectButton","step":"select","snapshot":"/abs/path/to/snapshot/dir"}
{"event":"not_logged_in"}
{"event":"dry_run","mode":"comments","selected":20}
{"event":"done","mode":"comments","total":40,"reason":"empty"}   reason is "empty", "max" or "dry_run"
{"event":"login_ok"}
{"event":"doctor","loggedIn":true,"ok":true,"checks":[{"page":"comments","key":"selectButton","ok":true,"count":1}, ...]}
{"event":"error","message":"..."}
```

## Selector config

`src/selectors.default.json`, exactly this content:

```json
{
  "version": 1,
  "paths": {
    "login": "/accounts/login/",
    "comments": "/your_activity/interactions/comments",
    "likes": "/your_activity/interactions/likes"
  },
  "sessionCookie": "sessionid",
  "selectButton": { "css": "span", "text": "Select" },
  "itemCheckbox": { "css": "div[style*=\"circle__outline\"]" },
  "actionButton": {
    "comments": { "css": "span", "text": "Delete" },
    "likes": { "css": "span", "text": "Unlike" }
  },
  "confirmButton": {
    "comments": { "css": "div[role=\"dialog\"] button", "text": "Delete" },
    "likes": { "css": "div[role=\"dialog\"] button", "text": "Unlike" }
  },
  "emptyState": {
    "comments": [
      { "css": "span", "text": "You haven't commented on anything" },
      { "css": "span", "text": "No results" }
    ],
    "likes": [
      { "css": "span", "text": "You haven't liked anything" },
      { "css": "span", "text": "No results" }
    ]
  },
  "errorDialog": { "css": "div[role=\"dialog\"]", "contains": "There was a problem" },
  "errorDialogOk": { "css": "div[role=\"dialog\"] button", "text": "OK" }
}
```

A lookup is `{ "css": string, "text"?: string, "contains"?: string }`:

- `css` alone: every element matching the CSS selector.
- with `text`: only elements whose `innerText`, trimmed, equals `text` exactly (case sensitive).
- with `contains`: only elements whose `innerText` includes the string.

Implement the filtering inside the page (`page.evaluate` or `locator.evaluateAll`), not with Playwright text engines, so that the meaning stays exactly as written above.

Merge order: defaults, then `<home>/selectors.json` if present, then the `--selectors` file if given. Merge is a deep merge of plain objects; arrays and lookup leaves (`css`/`text`/`contains` objects) are replaced whole. Validate after merging: unknown `version`, a missing key, or a lookup without a string `css` is a usage error (exit 2) that names the bad key.

These texts are Instagram's English UI. Other languages work by overriding the `text` values.

## Browser

Use `chromium.launchPersistentContext(profileDir, {...})` with `headless` from the flag, `channel: 'chrome'` when `--browser chrome`, viewport `{ width: 1280, height: 900 }`. Use the context's first page or create one. Always close the context before exiting, including on errors and on Ctrl-C (SIGINT gives exit code 130).

If `--browser chrome` fails to launch because Chrome is not installed, exit 1 with a message that suggests `--browser chromium` and `npx playwright install chromium`.

## Login

Logged in means: the browser context has a cookie named `sessionCookie` for the base URL's host with a non-empty value.

- `login`: if already logged in, emit `login_ok` and exit 0. Otherwise open `base + paths.login`, poll the cookies once a second until logged in or `--login-timeout-min` passes (exit 3). After login is detected wait 3 seconds so the profile is written, then close. `login` with `--headless` is a usage error.
- Every other browser command: open `base + paths.<mode>` and wait for the page to settle. If not logged in, or the final URL's path does not start with the requested path, emit `not_logged_in` and exit 3. Never type credentials and never read or copy cookies from any other browser.

## The wipe loop (`src/engine.js`)

```js
export async function runWipe(page, {
  mode,            // "comments" | "likes"
  baseUrl, selectors, batch, max, dryRun,
  onRateLimit,     // "stop" | "wait"
  waitMinutes, delayMs, timeoutMs,
  onEvent,         // (eventObject) => void
  saveSnapshot,    // async ({ key, step, message }) => snapshotDir
  sleep,           // async (ms) => void, injectable for tests
}) // resolves { status: "done"|"rate_limited"|"selector_failed"|"not_logged_in", total, reason?, snapshot? }
```

All clicks are done as a DOM click inside the page (`element.click()` through `evaluate`), not as a Playwright mouse click. Instagram overlays these elements and DOM clicks are what is proven to work on the real page.

Instagram re-renders these pages often. Never hold element handles across steps; re-query every time. A lookup that throws because the element detached or the page navigated is retried, not treated as a failure.

Each round:

1. **Wait for the page.** Poll every `delayMs` until one of: an `emptyState[mode]` lookup matches (finish: `done`, reason `empty`), or `selectButton` matches. If neither within `timeoutMs`: selector failure, key `selectButton`, step `select`.
   If both an empty-state lookup and `selectButton` match, the empty state wins.
2. **Enter select mode.** Click the first `selectButton` match.
3. **Select items.** Poll every `delayMs` for `itemCheckbox` matches. Click up to `batch` of them, in document order. If none appear within `timeoutMs`:
   - if `errorDialog` matches, go to the rate-limit branch;
   - otherwise selector failure, key `itemCheckbox`, step `pick`.
4. **Dry run stops here.** Emit `dry_run` with the number selected, finish `done`, reason `dry_run`.
5. **Remove.** Wait `delayMs`, click the first `actionButton[mode]` match (selector failure key `actionButton`, step `remove` if none within `timeoutMs`). Then click the first `confirmButton[mode]` match (key `confirmButton`, step `confirm`).
6. **Check the result.** Wait until `confirmButton[mode]` no longer matches, then for up to `timeoutMs`, polling every `delayMs`: if `errorDialog` matches, go to the rate-limit branch; if the page shows `selectButton` or an empty state again, the round succeeded.
7. **Count.** A successful round adds the number selected to `total` and emits `batch`. If `max` is set and `total >= max`, finish `done`, reason `max`. Otherwise start the next round.

Rate-limit branch: click `errorDialogOk` if it matches. Emit `rate_limited` with the action. With `stop`, finish `rate_limited`. With `wait`, sleep `waitMinutes` minutes scaled by a random factor between 0.9 and 1.1 (through the injected `sleep`), reload the page and start the next round. The round that hit the limit adds nothing to `total`.

Selector failure: call `saveSnapshot`, emit `selector_failed` with the key, step and snapshot path, finish `selector_failed`.

## Snapshot (`src/snapshot.js`)

`<home>/snapshots/<stamp>/` containing:

- `page.html`: `await page.content()`
- `screenshot.png`: full page screenshot
- `report.json`: `{ time, url, mode, step, key, lookup, message, selectorsVersion, toolVersion }` where `lookup` is the lookup object that failed

If the screenshot or HTML capture itself throws, still write `report.json` and record the capture error in it. The human-mode message after a selector failure names the snapshot folder, the failed key, and says to fix the lookup in `<home>/selectors.json` (run `instagram-clear selectors init` first) and run the command again.

## doctor

For each of `comments` and `likes`: open the page, wait `delayMs` three times, then count matches for `selectButton`, each `emptyState[mode]` lookup, and `itemCheckbox` before any click. A page is healthy when `selectButton` or an empty-state lookup matches. `ok` is true when logged in and both pages are healthy. Exit 0 when ok, 3 when not logged in, 4 when a page is unhealthy (save a snapshot for the first unhealthy page). doctor never clicks anything.

## Mock Instagram (`test/mock/**`, mock-site agent)

A local stand-in for the two activity pages, faithful to the DOM shapes the real site was observed to use, so the engine can be tested without an Instagram account. No dependencies: `node:http` only.

```js
// test/mock/server.js
export async function startMockServer({
  comments = 0,          // how many comments exist
  likes = 0,             // how many likes exist
  pageSize = 30,         // how many items the page renders at once
  rateLimitAfter = null, // after this many successful removals in total, every removal request fails
  variant = "default",   // "default" | "renamed"
  renderDelayMs = 150,   // delay before the list appears after load, and before it re-renders after a removal
  port = 0,
} = {}) // resolves { url, state, liftRateLimit(), close() }
```

- `url` is `http://127.0.0.1:<port>` with no trailing slash. `state` is a live object `{ comments, likes, removed, removalRequests }` kept on the server. `liftRateLimit()` makes removals succeed again. `close()` stops the server.
- Also runnable by hand: `node test/mock/server.js --comments 45 --likes 70 --port 4010` prints the URL and keeps running.

Routes:

- `GET /accounts/login/`: a page with a `<button id="mock-login">Log in</button>`. Clicking it sets the cookie `sessionid=mock-session; Path=/` and navigates to `/`.
- `GET /your_activity/interactions/comments` and `.../likes`: without a `sessionid` cookie, redirect (302) to `/accounts/login/`. With it, serve the activity page.
- `GET /__mock/items?mode=comments`: JSON `{ items: [{ id }], remaining }`, at most `pageSize` items.
- `POST /__mock/remove` with JSON `{ mode, ids }`: removes those ids and returns `{ ok: true }`, or returns `{ ok: false }` and removes nothing when rate limited. Always increments `state.removalRequests`.
- `GET /`: a plain page saying it is the mock.

The activity page is rendered by inline client-side JavaScript and must have these exact shapes:

- A `<span>Select</span>` button in the header. In variant `renamed` its text is `Choose` instead; nothing else changes. (This is how tests simulate Instagram changing its page.)
- After `renderDelayMs`, one row per item. Before select mode, rows have no checkbox.
- Clicking `Select` enters select mode: every row gets a checkbox `div` with inline style `mask-image: url("https://i.instagram.com/static/images/bloks/icons/generated/circle__outline__24-4x.png"); width: 24px; height: 24px; background-color: rgb(0, 0, 0);`. Clicking a checkbox toggles it; when selected its style uses `circle-check__filled__24-4x.png` instead, so it no longer matches `circle__outline`. In select mode the `Select` span is replaced by a `<span>Cancel</span>`.
- When at least one item is selected, a footer shows `<span>Delete</span>` on the comments page or `<span>Unlike</span>` on the likes page.
- Clicking that opens `<div role="dialog">` containing a title, `<button><div>Delete</div></button>` (or `Unlike`) and `<button><div>Cancel</div></button>`.
- Confirming posts to `/__mock/remove`. On success the dialog closes, the page leaves select mode, and after `renderDelayMs` the whole list is rebuilt from `/__mock/items` with new DOM nodes (old nodes are discarded, to reproduce the real page's re-rendering).
- On failure the confirm dialog is replaced by `<div role="dialog">` with the text `There was a problem with removing some or all of your content. Try removing it again.` and `<button><div>OK</div></button>`. Clicking OK closes it, leaves the items in place and leaves select mode.
- When no items remain, the page shows `<span>You haven't commented on anything</span>` or `<span>You haven't liked anything</span>`, and there is no `Select` span.

Include `test/mock/mock.test.js` (node:test, Playwright bundled Chromium, headless) proving the mock itself behaves as described: login redirect and cookie, select mode, checkbox style change, removal, rebuild, empty state, rate limit dialog, `renamed` variant.

## Docs (docs agent)

- `README.md`: what it does, a plain warning that removal is permanent and that Instagram's terms do not allow automation (use on your own account at your own risk), install (`npm install -g instagram-clear`, or `npx instagram-clear`, and running from a clone), quick start (`login`, `comments --dry-run`, `comments`, `likes`), the options table, exit codes, how the selector file works and how to repair it after Instagram changes its page, using it from an agent, rate limits, non-English accounts, where data is stored and that snapshots contain the user's own page content and should not be shared publicly, troubleshooting, credit to `kennethkn/instagram-activities-wipe` as the inspiration, license.
- `LICENSE`: MIT, `Copyright (c) 2026 Murod Mirzaliev`.
- `skill/SKILL.md`: an agent skill file with YAML frontmatter (`name: instagram-clear`, `description:` saying when to use it). It tells any agent how to operate the tool: check login with `doctor --json`, ask the user to sign in themselves with `login` (the agent never handles credentials), always get the user's explicit go-ahead before a non-dry run and only then pass `--yes`, run with `--json` and read the events, what each exit code means and what to do next, and the repair procedure for exit code 4: read `report.json`, open `screenshot.png` and `page.html` from the snapshot, find the element that now plays the failed role, write the new lookup to the user override file, verify with `doctor` and `--dry-run`, then resume. It must also say: never loop faster after a rate limit, and stop and report to the user after two failed repair attempts.

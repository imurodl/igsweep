---
name: instagram-clear
description: Use when the user asks to bulk-remove their own Instagram comments or likes, run instagram-clear, check whether it is ready, or repair its page lookups after exit code 4. Always get explicit user go-ahead before any non-dry run.
---

# instagram-clear

Use `instagram-clear`, a command-line tool that permanently removes the user's own Instagram comments or likes in bulk. It drives Instagram's own "Your activity" pages in a real browser window. It is not affiliated with Instagram or Meta.

Removal cannot be undone. Use it only on the user's own account. Instagram's terms of service do not allow automation. Before any non-dry run, tell the user what will be removed and get explicit user go-ahead. `comments` and `likes` are permanent; `comments --dry-run` and `likes --dry-run` are checks only.

## Safety rules

- Never handle the user's credentials. Do not ask for, type, read, store, repeat, or forward passwords, login codes, verification codes, session cookies, or other secrets. Never read or copy cookies from any other browser.
- Ask the user to sign in themselves with `instagram-clear login`. On Instagram's real login page, the user must sign in. If login is needed, stop until the user says login is complete.
- Always get the user's explicit go-ahead before a non-dry run. Only after that explicit go-ahead, pass `--yes`. Never pass `--yes` for a dry run, for exploration, or merely because the user asked you to check.
- `--dry-run` never presses the remove button. `--dry-run` never asks for confirmation. `--dry-run` selects items in one round, up to `--batch`, and reports how many would be removed.
- Do not remove anything except what the user asked for. `comments` removes the user's own comments. `likes` unlikes everything the user liked. `--max`, `--batch`, `--dry-run`, `--on-rate-limit`, and other flags change scope only as documented.
- Never retry faster after a rate limit. Wait. Do not start repeated retries. `--on-rate-limit wait` sleeps `--wait-minutes`, scaled by random factor 0.9 to 1.1, reloads, and continues. A rate-limited round adds nothing to `total`. If Instagram still refuses removals, report it.
- Stop and report to the user after two failed repair attempts. Do not make a third attempt.
- Snapshot files contain the user's private page content. Read snapshots only as needed. Do not upload or paste anything outside this session. Do not paste `page.html`, `screenshot.png`, `report.json`, page excerpts, private comments, likes, URLs from the page, or other snapshot contents into any external service, public issue, chat, commit, or document. Say which local snapshot folder failed and which key/step failed instead.
- On any non-dry run, Ctrl-C may stop mid-run. Check `doctor` before resuming. SIGINT exits with code 130. The tool closes the browser on exit, including errors.

## Run with `--json`

Run every agent operation with `--json`. With `--json`, stdout carries only JSON lines, one event each. Nothing else is written to stdout. In human mode, progress lines go to stderr with prefix `instagram-clear: `; the final summary goes to stdout.

Every event has `event` and `time` (ISO string). Events:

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

`rate_limited.action` is `stop` or `wait`. `done.reason` is `empty`, `max`, or `dry_run`. `done` reason `empty`: nothing left. `done` reason `max`: `--max` reached. `done` reason `dry_run`: dry run done. `mode` is `comments` or `likes`. `checks` entries have `page`, `key`, `ok`, and `count`; `page` is `comments` or `likes`. `batch.total` is cumulative removed in this run. `batch.removed` is the number removed in this round; `batch.selected` is the number selected. `dry_run.selected` is the number selected without removing.

## Start

1. Check the tool is available:

```sh
instagram-clear --version
```

2. Check login and page lookups. Changes nothing. Returns exit code 0 when logged in and both pages are healthy; 3 when not logged in; 4 when a page is unhealthy; saves a snapshot for the first unhealthy page when appropriate.

```sh
instagram-clear doctor --json
```

3. If `loggedIn` is false, or exit code 3 occurs, ask the user to run `instagram-clear login`, or run it only after the user is ready, then ask the user to sign in on Instagram's real login page. Never type credentials. Re-run `instagram-clear doctor --json`. If login timed out, ask the user to run `instagram-clear login` again; `--login-timeout-min` can be used on `login`. `login` with `--headless` is a usage error.

```sh
instagram-clear login
```

4. Choose `comments` or `likes`. First run a dry run. Tell the user `--dry-run` shows only one round up to `--batch`, not a full count of everything.

```sh
instagram-clear comments --dry-run --json
```

```sh
instagram-clear likes --dry-run --json
```

Optional dry-run flags: `--batch <n>`, `--delay-ms <n>`, `--timeout-ms <n>`, `--headless`, `--browser <chrome|chromium>`, `--profile <dir>`, `--selectors <file>`, `--base-url <url>`. `--batch` is 1 to 100. `--delay-ms` defaults to 1000. `--timeout-ms` defaults to 30000. `--batch` defaults to 20. `--headless` runs without a window. `--browser chrome` uses installed Google Chrome. `--browser chromium` uses Playwright's bundled Chromium. `--profile` defaults to `<home>/profile`. `--selectors` merges an extra override file last. `--base-url` defaults to `https://www.instagram.com`.

5. Get explicit user go-ahead for permanent removal. State the mode, any `--max`, any `--batch`, any rate-limit choice, and that removal cannot be undone. The confirmation questions are `This permanently removes your Instagram comments. Continue? [y/N]` for `comments`, and `This permanently removes your Instagram likes. Continue? [y/N]` for `likes`. `--yes` skips that question. Agents normally need `--yes` in non-terminal shells; pass it only after explicit user go-ahead.

Only then run:

```sh
instagram-clear comments --json --yes
```

```sh
instagram-clear likes --json --yes
```

For `comments`, permanently removes comments. For `likes`, permanently removes likes. Without `--dry-run`, `comments` and `likes` keep removing batches until nothing is left or `--max` removes at least n items. `--max` stops after removing at least n; it is not a promise to remove no more than n. `--max` + `--dry-run` still stops after the dry-run round. If confirmation is missing or declined, or arguments are bad, exit code 2. Confirmation is never needed for `--dry-run`.

Rate-limit choices:

```sh
instagram-clear comments --json --yes --on-rate-limit stop
```

```sh
instagram-clear comments --json --yes --on-rate-limit wait --wait-minutes 60
```

`--on-rate-limit stop` is the default. `--on-rate-limit wait` waits and continues. `--wait-minutes` defaults to 60. These are real removals; run only after explicit user go-ahead. Do not make any run faster to avoid a rate limit.

## Exit codes and next actions

| Code | Name | What to do next |
| --- | --- | --- |
| 0 | ok | Finished. `done.reason` is `empty`, `max`, or `dry_run`. `login_ok` means login succeeded. `doctor.ok` true means all checks passed. Summarize `total`, `selected`, `reason`, and checks. No retry needed. |
| 1 | error | Unexpected failure. Read the `error` event message. Report the failure. Check `doctor`. If `--browser chrome` cannot launch because Chrome is not installed, try `--browser chromium`; for Playwright's bundled Chromium, `npx playwright install chromium`. Do not retry blindly. |
| 2 | usage | Bad arguments, invalid selector config, confirmation missing or declined. Fix flags or JSON; the message or bad key should identify it. Run `instagram-clear selectors show`. Confirmation needs explicit user go-ahead before `--yes`. Do not retry unchanged. |
| 3 | not_logged_in | No Instagram session, wrong final page, or login timed out. Ask the user to run `instagram-clear login`. Check `doctor`. Confirm `--profile`, `INSTAGRAM_CLEAR_HOME`, `--base-url`, `--browser`, and `--headless` are intended. |
| 4 | selector_failed | A lookup found nothing within `--timeout-ms`, or `doctor` found an unhealthy page. `selector_failed` has `key`, `step`, `snapshot`. A snapshot was saved. Run the repair procedure below. Stop and report to the user after two failed repair attempts. |
| 5 | rate_limited | Instagram refused removals and `--on-rate-limit` is `stop`. Do not retry faster. Report `total`. Wait. Re-run only if the user wants, with `--on-rate-limit wait` or after enough time; explicit go-ahead is still required for a non-dry run. |

## Selector config

Defaults are shipped. User overrides:

```sh
instagram-clear selectors path
instagram-clear selectors init
instagram-clear selectors show
```

`<home>` is `~/.instagram-clear`, or `INSTAGRAM_CLEAR_HOME` if set. `<home>/selectors.json` holds user overrides. `selectors path` prints the override path. `selectors init` writes defaults to `<home>/selectors.json` if it does not exist. `selectors show` prints merged JSON. `--selectors <file>` adds an extra override file merged last.

Merge order: shipped defaults, then `<home>/selectors.json`, then `--selectors`. Deep-merge plain objects. Replace arrays and lookup leaves whole. Keep `version` 1. Only changed keys need to be present. Unknown `version`, missing key, or lookup without string `css` is usage error naming the bad key.

Lookup shape: `{ "css": string, "text"?: string, "contains"?: string }`. `css` alone matches every element matching CSS. `text` requires trimmed `innerText` equals `text`, case sensitive. `contains` requires `innerText` to include the string. Shipped texts are Instagram English UI. Non-English accounts can override `text`. Keep `css` unless it changed. `mode` selects `comments` or `likes`; `actionButton` and `confirmButton` have `.comments` and `.likes`; `emptyState` has `.comments` and `.likes` arrays.

## Repair procedure for exit code 4

Follow this numbered procedure. `report.key`, not a guess, names which JSON lookup failed. The `selector_failed.key` event has the same key. `report.step` says which stage failed. `report.lookup` is the failed lookup object. The failed round adds nothing to `total`; inspect `total` before deciding what remains. Count one repair attempt when verification still fails. Stop and report after two failed repair attempts.

1. Read `report.json` in the snapshot folder. `selector_failed.snapshot` gives the absolute folder; `report.time`, `report.url`, `report.mode`, `report.key`, `report.step`, `report.lookup`, `report.message`, `report.selectorsVersion`, and `report.toolVersion` are the fields. If screenshot or HTML capture itself failed, `report.json` is still written with capture error recorded; use whatever snapshot files exist.
2. Open `screenshot.png` (full-page screenshot) and `page.html` (`page.content()` output) from the same snapshot folder. Compare them with `report.lookup`.
3. Find the element that now plays the failed role. Inspect its tag, `innerText`, CSS, whether it is rendered, whether a dialog is open, whether the page is still on the requested page, and what text or attribute changed. Do not assume Instagram only renamed one word. Steps: `select` uses `selectButton`; `pick` uses `itemCheckbox`; `remove` uses `actionButton.comments` or `actionButton.likes`; `confirm` uses `confirmButton.comments` or `confirmButton.likes`. Other keys, including `emptyState`, `errorDialog`, `errorDialogOk`, `selectButton`, `itemCheckbox`, and `paths`, must match their roles in the shipped config.
4. Locate the user override file with `instagram-clear selectors path`. If it does not exist, run `instagram-clear selectors init`. Do not edit shipped `src/selectors.default.json`, do not edit code, and do not add dependencies. `--selectors <file>` can point at a separate override file; otherwise edit `<home>/selectors.json`.
5. Change one JSON lookup for the failed `key`, or the nested key named in `report`. Keep `version`. Preserve existing overrides. Include only changed keys; they merge over defaults. Repeat `css`, plus `text`, `contains`, or nothing else needed, inside the lookup because lookup leaves replace whole. `css` must be a string. Use `text` for trimmed exact match, `contains` for substring, or `css` alone. For `emptyState`, replace the whole array if needed. For `paths`, `sessionCookie`, `actionButton`, `confirmButton`, `emptyState`, `version`, `selectButton`, `itemCheckbox`, `errorDialog`, `errorDialogOk`, `paths.login`, `paths.comments`, `paths.likes`, `actionButton.comments`, `actionButton.likes`, `confirmButton.comments`, `confirmButton.likes`, `emptyState.comments`, or `emptyState.likes`, use the shipped shape.
6. Show the result:

```sh
instagram-clear selectors show
```

Worked example. Suppose `report.json` has `"key": "selectButton"`, `"step": "select"`, and `lookup` `{ "css": "span", "text": "Select" }`, but the screenshot shows the button now says `Choose`. `<home>/selectors.json` needs only:

```json
{
  "selectButton": {
    "css": "span",
    "text": "Choose"
  }
}
```

Only `selectButton` is replaced. Only `text` changed; `css` repeats `span`. Every other key still comes from defaults and earlier merged overrides. If `selectors init` wrote full defaults, edit `selectButton.text` instead. Change only the changed keys.

7. Verify login and lookups. `doctor` counts matches before any click; page is healthy when `selectButton` or an `emptyState` lookup matches; check `itemCheckbox` counts; `ok` requires login plus both pages. Run:

```sh
instagram-clear doctor --json
```

8. Verify the affected mode with `--dry-run`. For `mode` `comments`, run `instagram-clear comments --dry-run --json`. For `mode` `likes`, run `instagram-clear likes --dry-run --json`. Confirm `dry_run`, or `done`, is emitted instead of `selector_failed`, and confirm `doctor.ok` is true. `--dry-run` verification needs no `--yes`. If verification fails, this repair attempt failed; fix again for one final attempt only if already fewer than two attempts. Stop and report after two failed repair attempts.
9. Resume the original `comments` or `likes` run. For a real removal, renew explicit user go-ahead; only then run `instagram-clear comments --json --yes` or `instagram-clear likes --json --yes`. Preserve original `--batch`, `--max`, `--delay-ms`, `--timeout-ms`, `--on-rate-limit`, `--wait-minutes`, `--browser`, `--profile`, `--selectors`, `--base-url`, `--headless`, and `mode`. Remember `--max` counts removed this run; previous failed repair attempts removed nothing, but items removed before exit code 4 remain removed.

## Snapshot privacy

Snapshot folder contents:

- `page.html`: current page HTML.
- `screenshot.png`: full-page screenshot.
- `report.json`: `{ time, url, mode, step, key, lookup, message, selectorsVersion, toolVersion }`, plus capture error when screenshot or HTML capture failed.

Snapshots contain the user's own private page content. Keep them local. Do not share publicly. Do not upload or paste any snapshot contents anywhere outside this session. Report only safe diagnostic details: failed key, step, snapshot path, safe error summary, and what you changed. If two repair attempts failed, say what was tried, which key/step still fails, where the snapshot is, and what user decision is needed.

## Recovery checklist

- If `not_logged_in`, run `instagram-clear login`; user signs in.
- If `usage`, correct flags or selector JSON.
- If `selector_failed`, run repair; maximum two attempts.
- If `rate_limited`, do not retry faster; wait; `instagram-clear comments --json --yes --on-rate-limit wait --wait-minutes 60` is a real removal example, not permission; explicit user go-ahead is still required.
- If `error`, read `error.message`; check `doctor`.
- If `done`, report `mode`, `total`, `reason`.
- If `dry_run`, report `mode`, `selected`, `total` if present, and that nothing was removed.

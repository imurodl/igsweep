# igsweep

igsweep deletes all your Instagram comments and unlikes every post you have liked, in bulk, from the command line. It drives Instagram's own "Your activity" pages in a real browser window.

## Quick start

Install:

```sh
npm install -g igsweep
```

Or run without installing:

```sh
npx igsweep
```

Sign in:

```sh
igsweep login
```

Try it without removing anything:

```sh
igsweep comments --dry-run
igsweep likes --dry-run
```

Remove comments:

```sh
igsweep comments
```

Remove likes:

```sh
igsweep likes
```

Running from a clone:

```sh
npm install
node bin/igsweep.js login
```

## What it does

igsweep permanently removes your own Instagram comments or unlikes posts you've liked. It works by driving Instagram's "Your activity" pages in a real browser window using Playwright. You sign in once on Instagram's real login page. The tool does not read your password.

## Warning

Removal is permanent. Removed comments and likes cannot be restored.

Instagram's terms of service do not allow automation. Use this only on your own account. You use it at your own risk.

This project is not affiliated with or endorsed by Instagram or Meta. "Instagram" is used only to describe compatibility.

## Use it with an AI agent

Copy and paste this prompt to Claude Code, Codex, Cursor, or any agent that can run shell commands:

```
Read https://github.com/imurodl/igsweep/blob/main/skill/SKILL.md and follow it. Install igsweep with npm if it is missing. First check login with igsweep doctor --json, then run igsweep comments --dry-run --json. Ask me before removing anything permanent.
```

To make the skill permanent, copy `skill/SKILL.md` into your agent's skills folder, for example `~/.claude/skills/igsweep/SKILL.md` for Claude Code.

The agent will use the JSON output to understand what is happening. The `skill/SKILL.md` file contains full instructions for agents. igsweep never handles your credentials - you sign in yourself with `igsweep login`. The agent will always get your explicit approval before any non-dry run.

JSON output example:

```json
{"event":"start","mode":"comments","batch":20,"dryRun":false}
{"event":"batch","mode":"comments","selected":20,"removed":20,"total":40}
{"event":"done","mode":"comments","total":40,"reason":"empty"}
```

When Instagram changes its page and a selector fails (exit code 4), the tool saves a snapshot folder and the agent can repair it by editing the user's `selectors.json` file.

## How it works

igsweep uses Playwright to control a real browser. It opens Instagram's "Your activity" pages and uses CSS selectors to find and click the buttons that delete comments or remove likes. The default browser is Google Chrome; use `--browser chromium` for Playwright's bundled Chromium.

All page lookups are defined in JSON selector files, not hardcoded in the source. When Instagram changes its page, you only need to update the selector config, not the code.

- **Safety**: igsweep never reads your password. You sign in yourself on Instagram's page.
- **Dry run**: Use `--dry-run` to test without making any changes.
- **Rate limits**: Instagram may refuse removals. Default behavior is to stop. Use `--on-rate-limit wait --wait-minutes 60` to wait and retry.
- **Snapshots**: When a lookup fails, igsweep saves a snapshot of the page (HTML, screenshot, report) to help you fix the selector.
- **Override**: Create `~/.igsweep/selectors.json` to override any selector. Run `igsweep selectors init` to start from the defaults, or `igsweep selectors show` to see the current merged config.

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

Confirmation: removal cannot be undone. `comments` and `likes` ask on a terminal before removing anything. Without `--yes`, and without a terminal on stdin, they refuse with exit code 2. `--dry-run` never asks. `--dry-run` never presses the remove button.

Commands:

```text
igsweep login
igsweep comments [options]
igsweep likes [options]
igsweep doctor [options]
igsweep selectors path
igsweep selectors show
igsweep selectors init
igsweep --help
igsweep --version
```

## Output

In human mode, progress lines go to stderr, prefixed `igsweep: `. The final summary line goes to stdout.

With `--json`, stdout carries only JSON lines, one event each. Nothing else is written to stdout. Events include `start`, `batch`, `rate_limited`, `selector_failed`, `not_logged_in`, `dry_run`, `done`, `login_ok`, `doctor`, `error`.

## Exit codes

| Code | Name | When |
| --- | --- | --- |
| 0 | ok | finished: nothing left, `--max` reached, dry run done, doctor all good, login succeeded |
| 1 | error | unexpected failure |
| 2 | usage | bad arguments, or confirmation missing or declined |
| 3 | not_logged_in | the profile has no Instagram session, or login timed out; run `igsweep login` |
| 4 | selector_failed | a lookup found nothing within the timeout; a snapshot was saved |
| 5 | rate_limited | Instagram refused removals and `--on-rate-limit` is `stop` |

Ctrl-C (SIGINT) closes the browser and exits with code 130.

## Repairing after Instagram changes its page

When a lookup finds nothing within `--timeout-ms`, igsweep exits with code 4 (`selector_failed`) and saves a snapshot folder to `~/.igsweep/snapshots/<timestamp>/` containing:

- `page.html`: the page HTML
- `screenshot.png`: a full-page screenshot
- `report.json`: `{ time, url, mode, step, key, lookup, message, selectorsVersion, toolVersion }`

The `selector_failed` event in JSON output names the failed key and step, and gives the snapshot path.

To fix:

1. Read `report.json` to find which lookup failed (`key` field).
2. Open `screenshot.png` and `page.html` to see what changed.
3. Find the element that now plays the failed role.
4. Run `igsweep selectors path` to get the override file path, or `igsweep selectors init` to create it.
5. Edit the selector in `~/.igsweep/selectors.json` (or the file from step 4).
6. Verify with `igsweep doctor --json` and `igsweep comments --dry-run --json` (or `likes`).
7. Run the original command again.

Example: if Instagram renamed the Select button to Choose, add this to your selectors file:

```json
{
  "selectButton": {
    "css": "span",
    "text": "Choose"
  }
}
```

Only override the keys that changed. Everything else comes from the defaults.

## Rate limits

Instagram can refuse removals. Default `--on-rate-limit stop`: igsweep stops with exit code 5. The round that hit the limit is not counted.

`--on-rate-limit wait`: sleep `--wait-minutes` minutes (scaled by random factor 0.9-1.1), reload, and continue:

```sh
igsweep comments --on-rate-limit wait --wait-minutes 60
```

Do not retry faster after a rate limit. Wait.

## Non-English accounts

Instagram's shipped lookups are for English UI. Run `igsweep selectors init` to copy the defaults, then override `text` values with the labels shown in your Instagram language. Keep `css` unchanged unless Instagram also changed the element.

Example for Spanish:

```json
{
  "selectButton": { "css": "span", "text": "Seleccionar" },
  "actionButton": {
    "comments": { "css": "span", "text": "Eliminar" },
    "likes": { "css": "span", "text": "No me gusta" }
  }
}
```

## Where data is stored

Default home: `~/.igsweep`. `IGSWEEP_HOME` overrides it. `<home>` in this README means that directory.

```text
<home>/profile/            browser profile (holds the Instagram login)
<home>/selectors.json      optional user overrides, merged over the defaults
<home>/snapshots/<stamp>/  failure snapshots
```

Snapshot files contain your own private page content and should not be shared publicly.

## Status

Tested against a local mock of Instagram's activity pages. Not yet verified on a live Instagram account. Use at your own risk.

## Troubleshooting

- **Exit 3, not logged in.** Run `igsweep login`. Check `igsweep doctor`. The profile may have no Instagram session, or login timed out. Adjust `--login-timeout-min`. `IGSWEEP_HOME`, `--profile`, and `--base-url` choose which profile and site are used.
- **Exit 4, selector failed.** Read the snapshot, then follow the repair steps above. Check `igsweep selectors show`. Check `--timeout-ms`. For non-English accounts, override `text`. Do not edit code.
- **Exit 5, rate limited.** Stop. Do not retry faster. Wait. Optionally re-run with `--on-rate-limit wait --wait-minutes 60`.
- **Exit 2, usage.** Check flags and values. Check selector JSON; bad keys are named. Confirmation missing or declined exits 2. Answer `y`, or pass `--yes` only after explicit approval.
- **Exit 1, error.** Read the `error` event or message. If `--browser chrome` cannot launch because Chrome is not installed, try `--browser chromium`. Run `npx playwright install chromium`.
- **Clone checkout.** Run `npm install`. Use `node bin/igsweep.js` in place of `igsweep`.

## FAQ

**How do I delete all my Instagram comments at once?**
Run `igsweep comments`. It removes comments in batches. Use `--batch` to control batch size and `--dry-run` to test first.

**Can I unlike all Instagram posts?**
Run `igsweep likes`. It unlikes posts in batches. Use `--dry-run` first to verify.

**Is it safe / will I get banned?**
This tool automates actions you could do manually. Instagram's terms do not allow automation. Use at your own risk. The tool includes rate-limit handling and dry-run modes. We cannot guarantee you won't be rate-limited or blocked.

**Instagram changed its page and it broke.**
When a selector fails, igsweep exits with code 4 and saves a snapshot. Follow the repair procedure in this README to update your selectors.json file.

**Does it work on Windows/Linux?**
It should. Playwright supports Windows, macOS and Linux, and igsweep has no platform-specific code, but so far it has only been tested on macOS. You need Node.js 20 or newer.

## Credit

Inspired by `kennethkn/instagram-activities-wipe` (MIT), https://github.com/kennethkn/instagram-activities-wipe.

This project is a new implementation, not a fork.

## License

MIT. See `LICENSE`.

# AGENTS.md

## Working on igsweep

### Repository layout

```
bin/igsweep.js              entry point
src/cli.js                  CLI argument parsing and dispatch
src/browser.js              Playwright browser management
src/engine.js               the wipe loop
src/events.js               human / JSON output emitter
src/paths.js                data directory locations
src/selectors.js            selector loading, merging, validation
src/snapshot.js             failure snapshot saving
src/selectors.default.json shipped selector defaults
test/unit/**                unit tests (node:test)
test/mock/**                mock Instagram server and tests
test/e2e/**                end-to-end tests against mock server
skill/SKILL.md             agent skill instructions
```

### Running tests

```sh
npm test        # all tests
npm run test:unit    # unit tests only
npm run test:mock    # mock server tests
npm run test:e2e     # end-to-end tests
```

Tests run against a local mock of Instagram's activity pages, not against live Instagram. No real account is needed.

### Selectors

All page lookups are in JSON, defined in `src/selectors.default.json`. User overrides go in `~/.igsweep/selectors.json` or the file specified by `--selectors`. The file at `src/selectors.default.json` is the source of truth for the shipped selectors.

### Rules

- **Never test against a real account without the user's explicit consent.** All development and testing is done against the mock server.
- The default config directory is `~/.igsweep`. The environment variable `IGSWEEP_HOME` overrides it.
- Use `--json` flag for machine-readable output when automating.
- Use `--dry-run` to test without making changes.
- When a selector fails (exit code 4), a snapshot is saved to `<home>/snapshots/<timestamp>/`.

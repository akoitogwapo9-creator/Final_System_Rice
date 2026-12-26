# Dev Studio for the Silago registry

Open the project folder containing package.json in Codex. Select Dev Studio in a new session to load its tools. The project workflow also runs from a terminal without an active Codex session.

## Commands

| Goal | Command |
| --- | --- |
| Install on a fresh checkout with Node 24 | npm ci |
| Start the development server with staging configuration | npm run dev |
| Run every tests/*.test.mjs file | npm test |
| Type check, syntax check, test and build | npm run verify |
| Include the Edge browser test | npm run verify:full |
| Repeat browser checks using existing dist assets | npm run test:browser |

When npm is absent from PATH and dependencies are installed, run node scripts/verify.mjs --browser. The runner stops on the first failed stage and returns a nonzero status. It builds dist locally and does not push, deploy or run SQL.

## Browser coverage

The browser test renders the actual SeedAnalytics component using esbuild, production CSS and three synthetic records. It checks farmer ranking, yield ranking, barangay selection, seed grouping, page overflow and browser errors at 1440 and 390 pixels. Network requests are blocked. Extend scripts/browser-check.mjs when adding new flows. This is a component check. It does not verify live login, Supabase writes, GIS tiles or print output.

The test looks for Playwright bundled with local-studio/dev-studio under CODEX_HOME or ~/.codex. It falls back to an installed playwright package. Set PLAYWRIGHT_MODULE to an absolute Playwright package path to override discovery. Microsoft Edge is the default. PW_CHANNEL can select another installed Playwright channel.

## Review checklist

1. Record the user story, intended role and expected result.
2. Reproduce the issue with a fixture and add a focused test.
3. Make the smallest relevant change and run the full workflow.
4. For data changes, test on staging with synthetic records. Confirm access boundaries and rollback behavior independently.
5. Record test counts, browser sizes, build warnings and any unverified behavior. Keep local, GitHub and production status separate.

scripts/assistance-sql-check.mjs runs the migrations and the Agricultural Assistance rules on an isolated in-memory PostgreSQL (PGlite). scripts/assistance-check.mjs opens the same rules in a real browser with sample farmers. Neither one reaches Supabase. PGlite has one connection, so two releases at the very same moment still need a check on a staging project. See docs/ASSISTANCE.md.

scripts/registration-sql-check.mjs runs the registration, document and flood depth rules on the same in-memory PostgreSQL. `node scripts/service-check.mjs --details` opens the matching screens. HALF=1 or HALF=2 runs one half.

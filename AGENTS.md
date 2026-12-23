# Rice Registry development workflow

Work from the directory containing package.json. Preserve the existing UI, role boundaries and registration flow unless the task explicitly changes them. Keep operational records and credentials out of fixtures and screenshots.

## Plan and implement

- For a bug, reproduce it, isolate the cause and add a failing regression test. For a feature, identify affected roles, acceptance criteria and expected behavior first. Use the relevant Dev Studio Superpowers skills when available.
- Add Node tests under tests with the .test.mjs suffix. Exercise edge cases such as missing fields, multiple parcels per farmer, zero harvested area and staff scope.
- For visual work use Frontend Design within existing components and styles. Check keyboard use and responsive layouts. Keep unrelated pages unchanged.
- For version-dependent APIs use Context7 when connected. Resolve the library, then query documentation for the installed version using public technical questions. Keep project code and credentials private.
- When Ralph Loop is explicitly requested, use a task-specific prd.json and progress.txt. Work on one unblocked story per attempt, verify criteria, record evidence and stop after three attempts unless another limit is requested.

## Verify and deliver

Use Node 24. Install locked dependencies with npm ci on a fresh checkout. Run node scripts/verify.mjs for type checking, oversight JavaScript syntax, all Node tests and production build. Run node scripts/verify.mjs --browser for the complete local workflow. See docs/DEV_STUDIO.md for prerequisites and coverage.

Test changed workflows with synthetic data. For database or auth changes verify role access, denied requests and persistence on an isolated staging project. Report checks actually run, skipped checks and failure details. Treat a Git push to main as a production release because Vercel auto-deploys. Publish only when requested.

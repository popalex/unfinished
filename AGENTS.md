# Working on imagegen-harness

## Git workflow

- Check `git status --short --branch` before editing. Preserve unrelated work.
- Start each feature on its own branch from `main`, such as
  `feat/image-variants`. Use `fix/`, `docs/` or `chore/` for other changes.
- Make each commit one change that can be reviewed and reverted on its own.
  Include the tests and docs for that change. Keep unrelated cleanup separate.
- Stage specific files or hunks. Read `git diff --cached`, run
  `git diff --cached --check` and run `pnpm check` on Node 26.
- Use a short imperative subject, such as `fix: preserve slot order on refresh`.
  Explain the reason in the body when the diff alone would leave it unclear.
- Before merging, review `git diff main...HEAD` and check the full feature.
  Report which checks passed and which still need a live service or GPU.

## Local development

- Keep every host port free, including loopback. Use project Docker networks
  and follow the [Compose checks](docs/architecture.md#verify-the-port-policy).
- Use a fake image worker for local tests. Keep credentials and generated
  images out of Git.

## Architecture review

Review the full branch against the [implementation checklist](docs/architecture.md#implementation-review).
Apply the relevant checks while writing the code and again before merging.
Run the full Playwright suite after the last change to browser behavior, services
or containers. Record any checks that still need hardware or credentials.

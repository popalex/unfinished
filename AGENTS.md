# Working on imagegen-harness

## Git workflow

- Check `git status --short --branch` before editing. Preserve unrelated work.
- Start each feature on its own branch from `main`, such as
  `feat/image-variants`. Use `fix/`, `docs/` or `chore/` for other changes.
- Make each commit one change that can be reviewed and reverted on its own.
  Include the tests and docs for that change. Keep unrelated cleanup separate.
- Stage specific files or hunks. Read `git diff --cached`, run
  `git diff --cached --check` and run `make check` in the Node 26 container.
- Before merging, review `git diff main...HEAD` and check the full feature.
  Report which checks passed and which still need a live service or GPU.

## Commit messages

Follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/)
and [Git's guidance on log messages](https://git-scm.com/docs/SubmittingPatches).

- Write `type(scope): imperative summary`. Omit the scope when the change
  covers the whole project. For example, `fix(chat): keep the draft on refresh`.
- Use `feat` for new behavior and `fix` for a bug. Choose a specific type such
  as `docs`, `test`, `build`, `ci` or `refactor` for other work.
- Aim for about 50 characters in the subject. Start the summary with a verb
  and omit the final period.
- When the reason needs context, leave a blank line and explain the problem,
  the decision and any consequence for users. Link an issue only if it exists.
- Mark incompatible changes with `!` before the colon and explain the migration
  in a `BREAKING CHANGE:` footer.

## Local development

- Leave the server's Node.js installations, shell version and defaults alone.
  Run project tools through Make and Docker. Use the latest Node LTS patch
  in the Next.js image. Keep TypeScript pinned at 6.0.3 for now.
- Keep every host port free, including loopback. Use project Docker networks
  and follow the [Compose checks](docs/architecture.md#verify-the-port-policy).
- Use a fake image worker for local tests. Keep credentials and generated
  images out of Git.

## Architecture review

Review the full branch against the [implementation checklist](docs/architecture.md#implementation-review).
Apply the relevant checks while writing the code and again before merging.
Run the full Playwright suite after the last change to browser behavior, services
or containers. Record any checks that still need hardware or credentials.

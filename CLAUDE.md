# Working notes

## Commits

- Commit each change on its own as soon as it works: one fix, one feature, one doc update per commit. Don't batch unrelated changes into one commit.
- Committing straight to `main` is fine for now. Feature branches and PRs come later.
- Run `npm run typecheck` and `npm test` before committing code. Run `npm run test:e2e` too when the change touches the viewer, placement, export or the PWA.
- Write the message as a short summary line, then a body that says why when it isn't obvious.
- Push to `origin main` after committing. The repo is public, so never commit secrets, `.env` files or personal data.

## Docs

- Record design choices and their reasons in `DECISIONS.md`, under the current phase.
- Keep `README.md` in step with the scripts in `package.json` and the features that ship.

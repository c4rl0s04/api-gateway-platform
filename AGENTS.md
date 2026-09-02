# API Gateway Platform — Agent Guide

## Start here

This repository's `docs/` vault is the authoritative project knowledge base.
Before making a non-trivial change, start with:

1. `docs/00-map/Project Map.md` to select the relevant domain and first
   authoritative note.
2. `docs/00-map/Development.md` for package ownership, implementation
   workflows, tests, and documentation rules.
3. `docs/00-map/Decision Records.md` when a change affects an established
   architectural decision.

Use `docs/00-map/Documentation Index.md` to locate current, verified notes.
Prefer the smallest authoritative architecture, package, guide, reference, or
runbook note for the task. Do not introduce a parallel documentation structure
such as a root `CONTEXT.md` or `docs/adr/`.

## Working conventions

- Respect workspace and package boundaries documented in
  `docs/02-architecture/Monorepo and Packages.md`.
- Preserve established architectural decisions unless the task explicitly calls
  for changing one; create or update the appropriate record in
  `docs/05-decisions/` when that rationale changes.
- Follow the guides and runbooks under `docs/04-guides/` and
  `docs/07-runbooks/` for development and operational work.
- Inspect the relevant existing implementation and documentation before making
  assumptions about current behavior.

## Documentation requirements

For every code change, update the affected documentation or explicitly state
`No documentation impact` in the pull request. Follow
`docs/04-guides/How to Document the Project.md`:

- Use the matching template in `docs/_templates/` for new notes.
- Cite stable repository paths for implementation claims.
- Clearly distinguish current behavior from planned behavior.
- Regenerate and validate documentation when it changes:

  ```bash
  npm run docs:index
  npm run docs:check
  ```

## Verification

Run the narrowest relevant checks first. For the repository-wide test suites,
use `npm run test` and, when a platform integration change warrants it,
`npm run test:platform`. See `docs/04-guides/How to Run Tests.md` for the
authoritative commands and scope.

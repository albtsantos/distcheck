# distcheck

An npm package: a CLI that fails a deploy when the build output contains a
server secret, a source map, an import cycle, or a file that must not ship.
`README.md` has usage and every option.

- Layout: `src/checks` has the four checks, `src/core` what they share,
  `src/config` the config contract and loader, `src/cli.ts` the binary.
  `src/index.ts` is the public API. `index.unit.test.ts` pins it: change both
  together.
- Keep it small. Add a check, an option or a dependency only for a real
  project that cannot deploy safely without it. Runtime dependencies are
  `commander` and `zod`.
- Each check validates its options with a strict Zod schema in its constructor.
  An unknown option must fail.
- Findings and logs carry a secret's name and fingerprint, never its value.
  Tests use invented secrets. Never copy a real project's secret files,
  allowlist or build output into the repository.
- Style: classes for checks, named types above their use, multi-line JSDoc
  that says why, runtime imports before type imports, `*.unit.test.ts` beside
  the source, temporary directories for fixtures.
- README: short sentences, what the user gets, no filler. Its code samples
  must compile against the public API and its sample output must come from a
  real run.
- Checks, one at a time: `pnpm run lint`, `pnpm run types:check`,
  `pnpm run test:unit`, `pnpm run test:e2e` (builds `dist`, then runs the
  binary). Format with `pnpm run format`.
- Do not publish to npm or push unless a maintainer asks.

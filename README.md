# distcheck

Checks a build before it deploys. The run fails when the output contains:

- a server secret in a client file
- a source map
- an import cycle between built modules
- a generated file the deploy must not upload, such as `.env` or `wrangler.json`

It reads the build directory, so it works with any framework and bundler.
Tested against React Router, Astro, and OpenNext builds.

## Install

```bash
npm install --save-dev distcheck
```

Requires Node.js 22.18 or later.

## Configure

Create `distcheck.config.ts` in the project root and list the checks to run:

```ts
import {
  BuildOutputPolicyCheck,
  ClientSecretScanCheck,
  defineConfig,
  ModuleCycleCheck,
  SourceMapCheck
} from "distcheck"

export default defineConfig({
  checks: [
    new ClientSecretScanCheck({
      allowedSecretNames: ["PUBLIC_API_URL", "VERSION"],
      directory: "build/client",
      secretFiles: [
        { path: ".dev.vars" },
        { path: ".dev.vars.tpl", required: true, scanValues: false }
      ]
    }),
    new SourceMapCheck({ directory: "build/client" }),
    new ModuleCycleCheck({ directory: "build/server" }),
    new BuildOutputPolicyCheck({
      directory: "build/client",
      ignoreFile: ".assetsignore",
      rules: [
        {
          code: "CLIENT_OUTPUT_FILE_NOT_IGNORED",
          message:
            "Generated environment file is not in the asset ignore file.",
          path: "**/.dev.vars"
        }
      ]
    })
  ]
})
```

- Paths resolve from the directory of the config file.
- An unknown option is an error. A typo cannot turn a check off.
- Node loads the file without a compile step. Use plain TypeScript: no enums,
  namespaces, or path aliases. `.mts`, `.js`, and `.mjs` also work.

## Run

Run it after the build and before the deploy:

```bash
npx distcheck
```

```text
[distcheck] INFO Running 4 check(s)
[distcheck] INFO client-secret-scan: running
[distcheck] ERROR client-secret-scan: failed with 1 error(s) in 0ms
[distcheck] ERROR [client-secret-scan] CLIENT_SECRET_VALUE_FOUND Client bundle contains the value for blocked secret DATABASE_URL. (build/client/assets/entry.js)
  - Secret fingerprint: sha256:e081938bd981
[distcheck] INFO source-map: running
[distcheck] ERROR source-map: failed with 1 error(s) in 0ms
[distcheck] ERROR [source-map] SOURCE_MAP_FOUND Source map file found in build/client. (build/client/assets/entry.js.map)
[distcheck] INFO module-cycle: running
[distcheck] INFO module-cycle: passed in 1ms
[distcheck] INFO build-output-policy: running
[distcheck] INFO build-output-policy: passed in 0ms
[distcheck] ERROR Build output checks failed.
```

| Option                | Meaning                                                                                                               |
| --------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `-c, --config <path>` | Config file to use. Default: `distcheck.config.ts`, `.mts`, `.js`, or `.mjs` in the current directory, in that order. |
| `--verbose`           | Print debug logs.                                                                                                     |
| `-V, --version`       | Print the version.                                                                                                    |

| Exit code | Meaning                                                  |
| --------- | -------------------------------------------------------- |
| `0`       | No errors. Warnings are printed and do not fail the run. |
| `1`       | A check reported an error, or the config did not load.   |

## Checks

Checks run in the order of the config. Every check runs, even after one fails.

### ClientSecretScanCheck

Finds server secrets in client files.

Every variable in the secret files is blocked. Only the names in
`allowedSecretNames` may appear in client files. A new secret is blocked
without a config change.

It searches each client file for:

- The variable name, as a whole identifier. Blocking `RUNTIME_ENV` does not
  flag `NEXT_PUBLIC_RUNTIME_ENV`.
- The value, as written and as escaped inside a string literal.

A finding prints a short hash of the value, never the value.

| Option                      | Default                                        | Meaning                                                                                  |
| --------------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `directory`                 | required                                       | Client output directory to scan.                                                         |
| `secretFiles`               | required                                       | Dotenv files that declare the variables. At least one.                                   |
| `secretFiles[].path`        | required                                       | Path to the file.                                                                        |
| `secretFiles[].required`    | `false`                                        | Fail when the file is missing.                                                           |
| `secretFiles[].scanValues`  | `true`                                         | Search for the values too. Set `false` for a committed template that holds placeholders. |
| `allowedSecretNames`        | required                                       | Names allowed in client files.                                                           |
| `allowedSecretNamePatterns` | `[]`                                           | Regular expressions for allowed names.                                                   |
| `minimumSecretLength`       | `12`                                           | Shortest value to search for. Shorter values match by chance.                            |
| `textExtensions`            | common text types, and files with no extension | Extensions of the files to read.                                                         |

| Code                          | Severity | Meaning                                            |
| ----------------------------- | -------- | -------------------------------------------------- |
| `CLIENT_SECRET_NAME_FOUND`    | error    | A blocked name is in a client file.                |
| `CLIENT_SECRET_VALUE_FOUND`   | error    | The value of a blocked secret is in a client file. |
| `SECRET_FILE_MISSING`         | error    | A required secret file does not exist.             |
| `CLIENT_SECRET_NAMES_MISSING` | warning  | No variables were read, so nothing was scanned.    |
| `CLIENT_DIRECTORY_MISSING`    | error    | The output directory does not exist.               |

### SourceMapCheck

Finds source maps: `.map` files, and maps embedded in a file as a data URL.

A `sourceMappingURL` comment that names a file is allowed when that file is
not in the output.

| Option      | Default  | Meaning                   |
| ----------- | -------- | ------------------------- |
| `directory` | required | Output directory to scan. |

| Code                           | Severity | Meaning                              |
| ------------------------------ | -------- | ------------------------------------ |
| `SOURCE_MAP_FOUND`             | error    | A `.map` file is in the output.      |
| `SOURCE_MAP_INLINE_FOUND`      | error    | A file embeds its source map.        |
| `SOURCE_MAP_DIRECTORY_MISSING` | error    | The output directory does not exist. |

### ModuleCycleCheck

Finds static import cycles between built modules.

A build with a cycle can deploy and then fail at startup, because its modules
initialize in the wrong order.

| Option       | Default   | Meaning                                |
| ------------ | --------- | -------------------------------------- |
| `directory`  | required  | Directory of built JavaScript modules. |
| `extensions` | `[".js"]` | Extensions of the modules to follow.   |

| Code                             | Severity | Meaning                                       |
| -------------------------------- | -------- | --------------------------------------------- |
| `MODULE_CYCLE_FOUND`             | error    | One cycle, printed as `a.js -> b.js -> a.js`. |
| `MODULE_CYCLE_DIRECTORY_MISSING` | error    | The directory does not exist.                 |

### BuildOutputPolicyCheck

Finds files that must not be deployed, by path.

- With `ignoreFile`: every matching file must be listed in the ignore file the
  deploy reads, such as `.assetsignore`. An unlisted file is an error.
- Without `ignoreFile`: every matching file is reported at the severity of its
  rule.

An ignore entry covers a file when it equals the file's path inside
`directory`, or matches it as a glob. `.env` covers the root `.env` only.
`**/.env` covers every `.env`.

| Option             | Default             | Meaning                                                                   |
| ------------------ | ------------------- | ------------------------------------------------------------------------- |
| `directory`        | required            | Output directory to scan.                                                 |
| `rules`            | required            | Files to find. At least one.                                              |
| `rules[].path`     | required            | Glob relative to `directory`. Supports `*`, `?`, and `**`.                |
| `rules[].code`     | required            | Code of the finding.                                                      |
| `rules[].message`  | required            | Message of the finding.                                                   |
| `rules[].severity` | `"warning"`         | Severity when there is no `ignoreFile`.                                   |
| `ignoreFile`       | none                | Ignore file that must list every matching file.                           |
| `ignoreFileBase`   | `"outputDirectory"` | Where `ignoreFile` resolves from: `"outputDirectory"` or `"projectRoot"`. |

| Code                             | Severity                                                      | Meaning                              |
| -------------------------------- | ------------------------------------------------------------- | ------------------------------------ |
| the `code` of the rule           | error with `ignoreFile`, otherwise the `severity` of the rule | A matching file is in the output.    |
| `BUILD_OUTPUT_DIRECTORY_MISSING` | error                                                         | The output directory does not exist. |

## Custom checks

Extend `DistCheck` and return findings from `run`:

```ts
import fs from "fs"
import path from "path"
import { DistCheck } from "distcheck"

import type { DistCheckResult, DistRunContext } from "distcheck"

class BundleSizeCheck extends DistCheck<{
  file: string
  maximumBytes: number
}> {
  readonly name = "bundle-size"

  run({ projectRoot }: DistRunContext): DistCheckResult {
    const filePath = path.resolve(projectRoot, this.input.file)
    const { size } = fs.statSync(filePath)

    return this.createResult(
      size > this.input.maximumBytes
        ? [
            {
              code: "BUNDLE_TOO_LARGE",
              filePath,
              message: `Bundle is ${size} bytes.`,
              severity: "error"
            }
          ]
        : []
    )
  }
}
```

`run` can be async. If it throws, the run reports `CHECK_RUNTIME_ERROR` for
that check and continues with the next.

## Limits

- Reads build output only. Not source code, not Git history.
- Searches only for the variables in your secret files. No entropy or token
  format detection.
- Does not find encoded copies of a value, such as base64.
- Finds import cycles by pattern matching, not parsing. Ignores dynamic
  `import()`.
- Skips symbolic links.

## Develop

```bash
pnpm install
pnpm run lint
pnpm run types:check
pnpm run test:unit
pnpm run test:e2e   # builds, then runs the binary against temporary projects
pnpm run format
```

## Maintainers

- [Alberto Santos](https://github.com/albtsantos)
- [Julia](https://github.com/juliacbg)

## License

MIT

import {
  BuildOutputPolicyCheck,
  ClientSecretScanCheck,
  ModuleCycleCheck,
  SourceMapCheck
} from "../checks"
import { SanityApp } from "../core/app"

/**
 * Client-visible variables that are intentionally allowed in platform bundles.
 *
 * Any variable parsed from `.dev.vars` or `.dev.vars.tpl` that is not listed
 * here is treated as server-only by default and must not appear in client
 * output.
 */
const PLATFORM_CLIENT_SECRET_ALLOWLIST = [
  "DD_RUM_APPLICATION_ID",
  "DD_RUM_CLIENT_TOKEN",
  "APP_API_URL",
  "APP_PLATFORM_URL",
  "APP_ASSETS_URL",
  "SEGMENT_WRITE_KEY",
  "STATSIG_CLIENT_API_KEY",
  "TURNSTILE_SITE_KEY",
  "VERSION",
  "WORKER_ENV"
] as const

/**
 * Sanity profile for `apps/platform`.
 *
 * The checks focus on deploy artifacts rather than source code: client bundles
 * must not reveal server secrets or source maps, server output must not contain
 * static module cycles, and sensitive client asset paths must remain listed in
 * the asset ignore file if they ever appear.
 */
class PlatformSanityApp extends SanityApp {
  readonly name = "platform"
  readonly relativePath = "apps/platform"

  getChecks() {
    return [
      new ClientSecretScanCheck({
        allowedSecretNames: PLATFORM_CLIENT_SECRET_ALLOWLIST,
        directory: "build/client",
        secretFiles: [
          { path: ".dev.vars", scanValues: true },
          { path: ".dev.vars.tpl", required: true, scanValues: false }
        ]
      }),
      new SourceMapCheck({
        directory: "build/client"
      }),
      new ModuleCycleCheck({
        directory: "build/server"
      }),
      new BuildOutputPolicyCheck({
        directory: "build/client",
        ignoreFile: ".assetsignore",
        rules: [
          {
            code: "CLIENT_OUTPUT_FILE_NOT_IGNORED",
            message:
              "Client build output contains a generated local environment file that is not listed in the asset ignore file.",
            path: "**/.dev.vars"
          },
          {
            code: "CLIENT_OUTPUT_FILE_NOT_IGNORED",
            message:
              "Client build output contains a generated local environment file that is not listed in the asset ignore file.",
            path: "**/.dev.vars.*"
          },
          {
            code: "CLIENT_OUTPUT_FILE_NOT_IGNORED",
            message:
              "Client build output contains a generated local environment file that is not listed in the asset ignore file.",
            path: "**/.env"
          },
          {
            code: "CLIENT_OUTPUT_FILE_NOT_IGNORED",
            message:
              "Client build output contains a generated local environment file that is not listed in the asset ignore file.",
            path: "**/.env.*"
          },
          {
            code: "CLIENT_OUTPUT_FILE_NOT_IGNORED",
            message:
              "Client build output contains generated Wrangler config that is not listed in the asset ignore file.",
            path: "**/wrangler.json"
          }
        ]
      })
    ]
  }
}

export { PLATFORM_CLIENT_SECRET_ALLOWLIST, PlatformSanityApp }

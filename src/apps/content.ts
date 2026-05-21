import {
  BuildOutputPolicyCheck,
  ClientSecretScanCheck,
  ModuleCycleCheck,
  SourceMapCheck
} from "../checks"
import { SanityApp } from "../core/app"

/**
 * Client-visible variables that are intentionally allowed in content assets.
 *
 * `apps/content` is an Astro app, so most environment access should stay in the
 * server-rendered worker output. The public allowlist is intentionally narrow:
 * asset and platform URLs can shape rendered public pages, while Studio and
 * Datadog server keys remain blocked by default.
 */
const CONTENT_CLIENT_SECRET_ALLOWLIST = [
  "APP_ASSETS_URL",
  "APP_PLATFORM_URL",
  "VERSION",
  "WORKER_ENV"
] as const

/**
 * Sanity profile for `apps/content`.
 *
 * Astro produces public browser assets under `dist/client` and worker chunks
 * under `dist/server`. The content profile scans the client assets for leaked
 * server-only names/values, checks the generated `.mjs` worker graph for static
 * import cycles, and keeps source maps plus sensitive dotfiles visible in
 * deploy logs.
 */
class ContentSanityApp extends SanityApp {
  readonly name = "content"
  readonly relativePath = "apps/content"

  getChecks() {
    return [
      new ClientSecretScanCheck({
        allowedSecretNames: CONTENT_CLIENT_SECRET_ALLOWLIST,
        directory: "dist/client",
        secretFiles: [
          { path: ".dev.vars", scanValues: true },
          { path: ".dev.vars.tpl", required: true, scanValues: false }
        ]
      }),
      new SourceMapCheck({
        directory: "dist/client"
      }),
      new ModuleCycleCheck({
        directory: "dist/server",
        extensions: [".mjs"]
      }),
      new BuildOutputPolicyCheck({
        directory: "dist",
        rules: [
          {
            code: "SENSITIVE_DOTFILE_IN_BUILD",
            message:
              "Build output contains a local secret/config dotfile. It is not client-exposed by this check, but should not be part of deployable artifacts.",
            patterns: ["**/.dev.vars", "**/.env", "**/.env.*"],
            severity: "warning"
          }
        ]
      })
    ]
  }
}

export { CONTENT_CLIENT_SECRET_ALLOWLIST, ContentSanityApp }

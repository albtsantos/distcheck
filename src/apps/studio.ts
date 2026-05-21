import {
  BuildOutputPolicyCheck,
  ClientSecretScanCheck,
  SourceMapCheck
} from "../checks"
import { SanityApp } from "../core/app"

/**
 * Studio variables that may intentionally appear in browser-delivered assets.
 *
 * Studio is mostly protected by Cloudflare Zero Trust, but `.open-next/assets`
 * is still browser-delivered Next.js output. Keep this list limited to
 * explicitly public variables; server URLs, API keys, tokens, and signing
 * secrets stay blocked by default.
 */
const STUDIO_CLIENT_SECRET_ALLOWLIST = [
  "NEXT_PUBLIC_VERSION",
  "NEXT_PUBLIC_WORKER_ENV"
] as const

/**
 * Sanity profile for `apps/studio`.
 *
 * OpenNext emits public browser assets under `.open-next/assets` and generated
 * worker/server output under `.open-next`. The Studio profile focuses on the
 * checks that are high-signal for this app: client asset secret leaks, public
 * source maps, and sensitive dotfiles copied into deploy artifacts.
 */
class StudioSanityApp extends SanityApp {
  readonly name = "studio"
  readonly relativePath = "apps/studio"

  getChecks() {
    return [
      new ClientSecretScanCheck({
        allowedSecretNames: STUDIO_CLIENT_SECRET_ALLOWLIST,
        directory: ".open-next/assets",
        secretFiles: [
          { path: ".env", scanValues: true },
          { path: ".env.tpl", required: true, scanValues: false }
        ]
      }),
      new SourceMapCheck({
        directory: ".open-next/assets"
      }),
      new BuildOutputPolicyCheck({
        directory: ".open-next",
        rules: [
          {
            code: "SENSITIVE_DOTFILE_IN_BUILD",
            message:
              "OpenNext output contains a local secret/config dotfile. This is not client-exposed by this check, but should not be part of deployable artifacts.",
            patterns: [
              "**/.dev.vars",
              "**/.dev.vars.*",
              "**/.env",
              "**/.env.*"
            ],
            severity: "warning"
          }
        ]
      })
    ]
  }
}

export { STUDIO_CLIENT_SECRET_ALLOWLIST, StudioSanityApp }

import { ContentSanityApp } from "./content"
import { PlatformSanityApp } from "./platform"
import { StudioSanityApp } from "./studio"

import type { SanityApp } from "../core/app"

export * from "./content"
export * from "./platform"
export * from "./studio"

/**
 * Registry of app sanity profiles addressable by the CLI.
 */
const SANITY_APPS = {
  platform: new PlatformSanityApp(),
  content: new ContentSanityApp(),
  studio: new StudioSanityApp()
} as const

/**
 * Valid app names accepted by `deploy-sanity`.
 */
type SanityAppName = keyof typeof SANITY_APPS

/**
 * Returns the app profile for a CLI app name, if one is registered.
 */
function getSanityApp(name: string): SanityApp | undefined {
  return SANITY_APPS[name as SanityAppName]
}

/**
 * Returns all registered app profile names for help and error messages.
 */
function getSanityAppNames(): string[] {
  return Object.keys(SANITY_APPS)
}

export type { SanityAppName }
export { getSanityApp, getSanityAppNames }

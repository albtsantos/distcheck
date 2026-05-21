import fs from "fs"
import path from "path"

type WalkFilesOptions = {
  /**
   * Optional file extensions to include while walking.
   *
   * Extensions must include the leading dot. The empty string represents files
   * without an extension.
   */
  extensions?: readonly string[]
}

/**
 * Default text-like extensions that are safe to read during client bundle
 * scanning.
 *
 * Client output often includes extensionless worker assets, so the empty string
 * is intentionally included.
 */
const DEFAULT_TEXT_EXTENSIONS = [
  "",
  ".css",
  ".html",
  ".js",
  ".json",
  ".mjs",
  ".svg",
  ".txt",
  ".xml"
] as const

/**
 * Normalizes platform-specific path separators to POSIX-style paths.
 */
function normalizePath(filePath: string): string {
  return filePath.split(path.sep).join("/")
}

/**
 * Small wrapper used by checks to keep filesystem lookups easy to test.
 */
function pathExists(filePath: string): boolean {
  return fs.existsSync(filePath)
}

/**
 * Returns a POSIX-style path relative to `root`.
 */
function getRelativePath(root: string, filePath: string): string {
  return normalizePath(path.relative(root, filePath))
}

/**
 * Returns whether a file path should be treated as text by scanner checks.
 */
function isTextFilePath(
  filePath: string,
  extensions: readonly string[] = DEFAULT_TEXT_EXTENSIONS
): boolean {
  return extensions.includes(path.extname(filePath))
}

/**
 * Recursively lists regular files below a directory.
 *
 * Missing directories intentionally return an empty list; checks that require a
 * directory should validate existence before walking so they can emit a precise
 * finding code.
 */
function walkFiles(
  directory: string,
  options: WalkFilesOptions = {}
): string[] {
  if (!fs.existsSync(directory)) {
    return []
  }

  const files: string[] = []
  const entries = fs.readdirSync(directory, { withFileTypes: true })

  for (const entry of entries) {
    const filePath = path.join(directory, entry.name)

    if (entry.isDirectory()) {
      files.push(...walkFiles(filePath, options))
      continue
    }

    if (!entry.isFile()) {
      continue
    }

    if (
      options.extensions &&
      !options.extensions.includes(path.extname(filePath))
    ) {
      continue
    }

    files.push(filePath)
  }

  return files
}

/**
 * Walks upward from a starting directory until the monorepo workspace file is
 * found.
 */
function findWorkspaceRoot(startDirectory: string): string {
  let currentDirectory = path.resolve(startDirectory)

  while (true) {
    if (fs.existsSync(path.join(currentDirectory, "pnpm-workspace.yaml"))) {
      return currentDirectory
    }

    const parentDirectory = path.dirname(currentDirectory)

    if (parentDirectory === currentDirectory) {
      throw new Error(
        `Unable to find pnpm-workspace.yaml from ${startDirectory}.`
      )
    }

    currentDirectory = parentDirectory
  }
}

export {
  DEFAULT_TEXT_EXTENSIONS,
  findWorkspaceRoot,
  getRelativePath,
  isTextFilePath,
  normalizePath,
  pathExists,
  walkFiles
}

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
 * Default text-like extensions that are safe to read while scanning client
 * output.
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
 * Recursively lists regular files below a directory, sorted so findings come
 * out in the same order on every machine.
 *
 * Missing directories intentionally return an empty list; checks that require a
 * directory should validate existence before walking so they can emit a precise
 * finding code. Symbolic links are skipped, files and directories alike, so a
 * link can neither pull in files from outside the directory nor loop the walk.
 */
function walkFiles(
  directory: string,
  { extensions }: WalkFilesOptions = {}
): string[] {
  if (!fs.existsSync(directory)) {
    return []
  }

  const files: string[] = []
  const pendingDirectories = [directory]

  for (const currentDirectory of pendingDirectories) {
    const entries = fs.readdirSync(currentDirectory, { withFileTypes: true })

    for (const entry of entries) {
      const entryPath = path.join(currentDirectory, entry.name)

      if (entry.isDirectory()) {
        pendingDirectories.push(entryPath)
        continue
      }

      if (!entry.isFile()) {
        continue
      }

      if (extensions && !extensions.includes(path.extname(entryPath))) {
        continue
      }

      files.push(entryPath)
    }
  }

  return files.sort()
}

export {
  DEFAULT_TEXT_EXTENSIONS,
  getRelativePath,
  isTextFilePath,
  normalizePath,
  pathExists,
  walkFiles
}

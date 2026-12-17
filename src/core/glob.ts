/**
 * Escapes a literal string so it can be embedded inside a regular expression.
 */
function escapeRegExp(value: string): string {
  return value.replace(/[|\\{}()[\]^$+?.*]/g, "\\$&")
}

/**
 * Converts the small glob subset the checks need into a RegExp source.
 *
 * This is intentionally not a full glob implementation. Build output policy
 * rules and ignore files need `*`, `?`, and `**`, and supporting nothing else
 * keeps matching predictable.
 */
function globToRegExpSource(pattern: string): string {
  let source = ""
  let index = 0

  while (index < pattern.length) {
    const character = pattern.charAt(index)

    /**
     * A double-star path segment spans any number of directories, none
     * included, so a dotfile rule written under one also matches the dotfile
     * at the root.
     */
    if (pattern.startsWith("**/", index)) {
      source += "(?:.*/)?"
      index += 3
      continue
    }

    if (pattern.startsWith("**", index)) {
      source += ".*"
      index += 2
      continue
    }

    if (character === "*") {
      source += "[^/]*"
    } else if (character === "?") {
      source += "[^/]"
    } else {
      source += escapeRegExp(character)
    }

    index += 1
  }

  return source
}

/**
 * Matches a POSIX-style relative path against a glob pattern. Backslashes in
 * either are read as path separators.
 */
function matchesGlob(relativePath: string, pattern: string): boolean {
  const normalizedPath = relativePath.replaceAll("\\", "/")
  const normalizedPattern = pattern.replaceAll("\\", "/")

  return new RegExp(`^${globToRegExpSource(normalizedPattern)}$`).test(
    normalizedPath
  )
}

export { matchesGlob }

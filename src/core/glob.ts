/**
 * Escapes a literal string so it can be embedded inside a regular expression.
 */
function escapeRegExp(value: string): string {
  return value.replace(/[|\\{}()[\]^$+?.]/g, "\\$&")
}

/**
 * Converts the small glob subset needed by sanity checks into a RegExp source.
 *
 * This is intentionally not a full glob implementation. The checks currently
 * need `*`, `?`, and `**` for build artifact policy rules, which keeps the
 * package dependency-free and predictable.
 */
function globToRegExpSource(pattern: string): string {
  let source = ""

  for (let index = 0; index < pattern.length; index += 1) {
    const character = pattern.charAt(index)
    const nextCharacter = pattern.charAt(index + 1)

    if (character === "*" && nextCharacter === "*") {
      source += ".*"
      index += 1
      continue
    }

    if (character === "*") {
      source += "[^/]*"
      continue
    }

    if (character === "?") {
      source += "[^/]"
      continue
    }

    source += escapeRegExp(character)
  }

  return source
}

/**
 * Matches a POSIX-style relative path against a sanity glob pattern.
 *
 * Recursive basename patterns also match files at the directory root, which is
 * the behavior we need for sensitive dotfile rules.
 */
function matchesGlob(relativePath: string, pattern: string): boolean {
  const normalizedPath = relativePath.replaceAll("\\", "/")
  const normalizedPattern = pattern.replaceAll("\\", "/")
  const source = normalizedPattern.startsWith("**/")
    ? `^(?:.*\\/)?${globToRegExpSource(normalizedPattern.slice(3))}$`
    : `^${globToRegExpSource(normalizedPattern)}$`

  return new RegExp(source).test(normalizedPath)
}

export { matchesGlob }

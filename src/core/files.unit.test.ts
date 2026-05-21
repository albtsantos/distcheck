import fs from "fs"
import os from "os"
import path from "path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import {
  DEFAULT_TEXT_EXTENSIONS,
  findWorkspaceRoot,
  getRelativePath,
  isTextFilePath,
  normalizePath,
  pathExists,
  walkFiles
} from "./files"

describe("file helpers", () => {
  let root: string

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "sanity-files-"))
  })

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true })
  })

  it("normalizes paths and returns relative POSIX paths", () => {
    expect(normalizePath(["apps", "platform", "build"].join(path.sep))).toBe(
      "apps/platform/build"
    )
    expect(getRelativePath(root, path.join(root, "build", "client.js"))).toBe(
      "build/client.js"
    )
  })

  it("checks file existence and text file extensions", () => {
    const extensionlessFile = path.join(root, "worker")
    fs.writeFileSync(extensionlessFile, "")

    expect(pathExists(extensionlessFile)).toBe(true)
    expect(isTextFilePath(extensionlessFile)).toBe(true)
    expect(isTextFilePath(path.join(root, "asset.png"))).toBe(false)
    expect(DEFAULT_TEXT_EXTENSIONS).toContain(".js")
  })

  it("walks files recursively and supports extension filtering", () => {
    fs.mkdirSync(path.join(root, "nested"), { recursive: true })
    fs.writeFileSync(path.join(root, "entry.js"), "")
    fs.writeFileSync(path.join(root, "nested", "style.css"), "")
    fs.writeFileSync(path.join(root, "nested", "image.png"), "")

    expect(
      walkFiles(root, { extensions: [".js", ".css"] })
        .map((filePath) => getRelativePath(root, filePath))
        .sort()
    ).toStrictEqual(["entry.js", "nested/style.css"])
  })

  it("returns an empty file list for missing directories", () => {
    expect(walkFiles(path.join(root, "missing"))).toStrictEqual([])
  })

  it("finds the workspace root by walking upward", () => {
    fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "")
    const nestedDirectory = path.join(root, "apps", "platform")
    fs.mkdirSync(nestedDirectory, { recursive: true })

    expect(findWorkspaceRoot(nestedDirectory)).toBe(root)
  })

  it("throws when no workspace root can be found", () => {
    expect(() => findWorkspaceRoot(root)).toThrow(
      "Unable to find pnpm-workspace.yaml"
    )
  })
})

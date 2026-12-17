import fs from "fs"
import os from "os"
import path from "path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import {
  DEFAULT_TEXT_EXTENSIONS,
  getRelativePath,
  isTextFilePath,
  normalizePath,
  pathExists,
  walkFiles
} from "./files"

describe("file helpers", () => {
  let root: string

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "distcheck-files-"))
  })

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true })
  })

  it("normalizes paths and returns relative POSIX paths", () => {
    expect(normalizePath(["build", "client", "assets"].join(path.sep))).toBe(
      "build/client/assets"
    )
    expect(getRelativePath(root, path.join(root, "build", "client.js"))).toBe(
      "build/client.js"
    )
  })

  it("checks file existence and text file extensions", () => {
    const extensionlessFile = path.join(root, "worker")
    fs.writeFileSync(extensionlessFile, "")

    expect(pathExists(extensionlessFile)).toBe(true)
    expect(pathExists(path.join(root, "missing"))).toBe(false)
    expect(isTextFilePath(extensionlessFile)).toBe(true)
    expect(isTextFilePath(path.join(root, "asset.png"))).toBe(false)
    expect(isTextFilePath(path.join(root, "asset.png"), [".png"])).toBe(true)
    expect(DEFAULT_TEXT_EXTENSIONS).toContain(".js")
  })

  it("walks files recursively, sorted, and supports extension filtering", () => {
    fs.mkdirSync(path.join(root, "nested", "deeper"), { recursive: true })
    fs.writeFileSync(path.join(root, "entry.js"), "")
    fs.writeFileSync(path.join(root, "nested", "style.css"), "")
    fs.writeFileSync(path.join(root, "nested", "image.png"), "")
    fs.writeFileSync(path.join(root, "nested", "deeper", "chunk.js"), "")

    expect(
      walkFiles(root).map((filePath) => getRelativePath(root, filePath))
    ).toStrictEqual([
      "entry.js",
      "nested/deeper/chunk.js",
      "nested/image.png",
      "nested/style.css"
    ])
    expect(
      walkFiles(root, { extensions: [".js", ".css"] }).map((filePath) =>
        getRelativePath(root, filePath)
      )
    ).toStrictEqual(["entry.js", "nested/deeper/chunk.js", "nested/style.css"])
  })

  it("lists regular files only, without following symbolic links", () => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "distcheck-linked-"))

    try {
      fs.writeFileSync(path.join(outside, "secret.js"), "")
      fs.writeFileSync(path.join(root, "entry.js"), "")
      fs.symlinkSync(outside, path.join(root, "linked"), "dir")
      fs.symlinkSync(
        path.join(outside, "secret.js"),
        path.join(root, "linked.js")
      )

      expect(
        walkFiles(root).map((filePath) => getRelativePath(root, filePath))
      ).toStrictEqual(["entry.js"])
    } finally {
      fs.rmSync(outside, { recursive: true, force: true })
    }
  })

  it("returns an empty file list for missing directories", () => {
    expect(walkFiles(path.join(root, "missing"))).toStrictEqual([])
  })
})

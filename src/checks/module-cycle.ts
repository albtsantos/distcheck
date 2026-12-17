import fs from "fs"
import path from "path"
import * as z from "zod"

import { DistCheck } from "../core/check"
import { getRelativePath, pathExists, walkFiles } from "../core/files"

import type { DistRunContext } from "../core/context"
import type { DistCheckResult, DistFinding } from "../core/result"

const MODULE_CYCLE_CHECK_NAME = "module-cycle"

const ModuleCycleCheckInputSchema = z.strictObject({
  /**
   * Project-root-relative directory containing built JavaScript modules.
   */
  directory: z.string().min(1),

  /**
   * File extensions to include in the static module graph, each with its
   * leading dot.
   */
  extensions: z
    .array(z.string().startsWith("."))
    .min(1, "declare at least one extension")
    .readonly()
    .default([".js"])
})

type ModuleCycleCheckInput = z.input<typeof ModuleCycleCheckInputSchema>

/**
 * Directed graph keyed by build-output-relative module paths.
 */
type ModuleGraph = Map<string, readonly string[]>

const STATIC_FROM_PATTERN =
  /\b(?:import|export)\s*[^;"']*?\bfrom\s*["']([^"']+)["']/g
const STATIC_BARE_IMPORT_PATTERN = /\bimport\s*["']([^"']+)["']/g

/**
 * Fails when built server output contains static ESM import cycles.
 *
 * This catches the class of production-only worker failures where bundling
 * succeeds, deploy succeeds, but the generated module graph initializes in an
 * order that breaks at runtime.
 */
class ModuleCycleCheck extends DistCheck<
  z.output<typeof ModuleCycleCheckInputSchema>
> {
  readonly name = MODULE_CYCLE_CHECK_NAME

  constructor(input: ModuleCycleCheckInput) {
    super(
      DistCheck.parseInput(
        MODULE_CYCLE_CHECK_NAME,
        ModuleCycleCheckInputSchema,
        input
      )
    )
  }

  run(context: DistRunContext): DistCheckResult {
    const directory = path.resolve(context.projectRoot, this.input.directory)

    if (!pathExists(directory)) {
      return this.createResult([
        {
          code: "MODULE_CYCLE_DIRECTORY_MISSING",
          message: `Build output directory does not exist: ${this.input.directory}.`,
          severity: "error"
        }
      ])
    }

    const graph = buildModuleGraph(directory, this.input.extensions)
    const cycles = findModuleCycles(graph)
    const findings: DistFinding[] = cycles.map((cycle) => ({
      code: "MODULE_CYCLE_FOUND",
      details: [cycle.join(" -> ")],
      message: "Built module graph contains a static import cycle.",
      severity: "error"
    }))

    return this.createResult(findings)
  }
}

function buildModuleGraph(
  directory: string,
  extensions: readonly string[]
): ModuleGraph {
  const files = walkFiles(directory, { extensions })
  const fileSet = new Set(
    files.map((filePath) => getRelativePath(directory, filePath))
  )
  const graph: ModuleGraph = new Map()

  for (const filePath of files) {
    const relativePath = getRelativePath(directory, filePath)
    const source = fs.readFileSync(filePath, "utf8")
    const dependencies = extractStaticModuleSpecifiers(source)
      .filter((specifier) => specifier.startsWith("."))
      .map((specifier) =>
        resolveModuleSpecifier(
          directory,
          relativePath,
          specifier,
          fileSet,
          extensions
        )
      )
      .filter((resolved): resolved is string => Boolean(resolved))

    graph.set(relativePath, [...new Set(dependencies)])
  }

  return graph
}

/**
 * Extracts only static import/export specifiers from built JavaScript.
 *
 * Dynamic imports are intentionally ignored because they do not participate in
 * the synchronous module-initialization cycle this check is meant to catch.
 */
function extractStaticModuleSpecifiers(source: string): string[] {
  const specifiers: string[] = []

  for (const pattern of [STATIC_FROM_PATTERN, STATIC_BARE_IMPORT_PATTERN]) {
    pattern.lastIndex = 0

    let match = pattern.exec(source)

    while (match) {
      const specifier = match[1]

      if (specifier) {
        specifiers.push(specifier)
      }

      match = pattern.exec(source)
    }
  }

  return specifiers
}

/**
 * Resolves a relative module specifier the same way built worker output usually
 * references local chunks: exact file, configured extension, or index module.
 */
function resolveModuleSpecifier(
  directory: string,
  importer: string,
  specifier: string,
  fileSet: ReadonlySet<string>,
  extensions: readonly string[]
): string | undefined {
  const basePath = getRelativePath(
    directory,
    path.resolve(directory, path.dirname(importer), specifier)
  )
  const candidates = [
    basePath,
    ...extensions.map((extension) => `${basePath}${extension}`),
    ...extensions.map((extension) =>
      path.join(basePath, `index${extension}`).replaceAll("\\", "/")
    )
  ]

  return candidates.find((candidate) => fileSet.has(candidate))
}

/**
 * Returns one representative cycle path for every cyclic strongly connected
 * component in the graph.
 */
function findModuleCycles(graph: ModuleGraph): string[][] {
  const components = findStronglyConnectedComponents(graph)

  return components
    .map((component) => findCyclePath(graph, component))
    .filter((cycle): cycle is string[] => Boolean(cycle))
}

/**
 * Tarjan strongly connected components implementation.
 *
 * Only cyclic components are returned: components with multiple nodes or a
 * single node that imports itself.
 */
function findStronglyConnectedComponents(graph: ModuleGraph): string[][] {
  let currentIndex = 0
  const stack: string[] = []
  const indices = new Map<string, number>()
  const lowLinks = new Map<string, number>()
  const onStack = new Set<string>()
  const components: string[][] = []

  function connect(node: string) {
    indices.set(node, currentIndex)
    lowLinks.set(node, currentIndex)
    currentIndex += 1
    stack.push(node)
    onStack.add(node)

    for (const dependency of graph.get(node) ?? []) {
      if (!indices.has(dependency)) {
        connect(dependency)
        lowLinks.set(
          node,
          Math.min(lowLinks.get(node) ?? 0, lowLinks.get(dependency) ?? 0)
        )
      } else if (onStack.has(dependency)) {
        lowLinks.set(
          node,
          Math.min(lowLinks.get(node) ?? 0, indices.get(dependency) ?? 0)
        )
      }
    }

    if (lowLinks.get(node) !== indices.get(node)) {
      return
    }

    const component: string[] = []
    let currentNode: string | undefined

    do {
      currentNode = stack.pop()

      if (!currentNode) {
        break
      }

      onStack.delete(currentNode)
      component.push(currentNode)
    } while (currentNode !== node)

    const hasSelfCycle =
      component.length === 1 &&
      Boolean(component[0] && graph.get(component[0])?.includes(component[0]))

    if (component.length > 1 || hasSelfCycle) {
      components.push(component.sort())
    }
  }

  for (const node of graph.keys()) {
    if (!indices.has(node)) {
      connect(node)
    }
  }

  return components
}

/**
 * Finds a concrete cycle path inside one cyclic component.
 */
function findCyclePath(
  graph: ModuleGraph,
  component: readonly string[]
): string[] | undefined {
  const componentSet = new Set(component)

  for (const startNode of component) {
    const path: string[] = []
    const visited = new Set<string>()
    const cycle = findCycleFromNode(
      graph,
      componentSet,
      startNode,
      startNode,
      path,
      visited
    )

    if (cycle) {
      return cycle
    }
  }

  return undefined
}

/**
 * Depth-first search used by `findCyclePath` to reconstruct a readable path.
 */
function findCycleFromNode(
  graph: ModuleGraph,
  component: ReadonlySet<string>,
  startNode: string,
  currentNode: string,
  path: string[],
  visited: Set<string>
): string[] | undefined {
  path.push(currentNode)
  visited.add(currentNode)

  for (const dependency of graph.get(currentNode) ?? []) {
    if (!component.has(dependency)) {
      continue
    }

    if (dependency === startNode) {
      return [...path, startNode]
    }

    if (visited.has(dependency)) {
      continue
    }

    const cycle = findCycleFromNode(
      graph,
      component,
      startNode,
      dependency,
      path,
      visited
    )

    if (cycle) {
      return cycle
    }
  }

  path.pop()
  return undefined
}

export type { ModuleCycleCheckInput, ModuleGraph }
export {
  ModuleCycleCheck,
  buildModuleGraph,
  extractStaticModuleSpecifiers,
  findModuleCycles
}

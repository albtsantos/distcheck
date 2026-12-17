import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    environment: "node",
    testTimeout: 10_000,
    projects: [
      {
        extends: true,
        test: {
          include: ["src/**/*.unit.test.ts"],
          name: "unit"
        }
      },
      {
        extends: true,
        test: {
          include: ["src/**/*.e2e.test.ts"],
          name: "e2e"
        }
      }
    ]
  }
})

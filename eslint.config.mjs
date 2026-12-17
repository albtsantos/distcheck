import js from "@eslint/js"
import eslintConfigPrettier from "eslint-config-prettier"
import jsdocPlugin from "eslint-plugin-jsdoc"
import tseslint from "typescript-eslint"

export default tseslint.config(
  {
    ignores: ["bin/**", "coverage/**", "dist/**", "**/*.mjs"]
  },
  js.configs.recommended,
  eslintConfigPrettier,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname
      }
    }
  },
  {
    plugins: {
      jsdoc: jsdocPlugin
    },
    rules: {
      "jsdoc/multiline-blocks": [
        "error",
        {
          noSingleLineBlocks: true,
          singleLineTags: ["lends", "type", "vitest-environment"]
        }
      ],
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }
      ],
      "@typescript-eslint/consistent-type-imports": "error",
      "no-empty": ["error", { allowEmptyCatch: true }],
      eqeqeq: "error",
      "no-var": "error",
      "prefer-const": "error",
      "prefer-template": "error",
      "no-console": "error"
    }
  }
)

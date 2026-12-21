import path from "node:path"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vitest/config"
import { assertIsolatedSupabaseEnv } from "./tests/guard/test-environment.ts"

const testEnv = {
  VITE_SUPABASE_URL: "http://127.0.0.1:28744",
  VITE_SUPABASE_ANON_KEY: "synthetic-test-anon-key",
}

// Fail closed before any test file is collected.
assertIsolatedSupabaseEnv({ ...process.env, ...testEnv }, "vitest environment")

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  test: {
    environment: "jsdom",
    globals: false,
    // Integration tests render the full App (auth + lazy routes + MSW);
    // under parallel jsdom load these legitimately exceed the 5s defaults.
    testTimeout: 20_000,
    env: testEnv,
    setupFiles: ["./tests/setup.ts"],
    include: [
      "src/features/**/*.test.ts",
      "src/features/**/*.test.tsx",
      "src/shared/**/*.test.ts",
      "src/infrastructure/**/*.test.ts",
      "tests/component/**/*.test.tsx",
      "tests/integration/**/*.test.{ts,tsx}",
      // Property-based invariant suites (tests/ root: cross-layer
      // imports by design, hence not under src/).
      "tests/*.property.test.ts",
      "scripts/**/*.test.mjs",
    ],
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary", "html"],
      include: ["src/**/*.{ts,tsx}"],
      exclude: [
        "src/infrastructure/supabase/database.types.ts",
        "src/main.tsx",
        "src/**/*.test.{ts,tsx}",
      ],
    },
  },
})

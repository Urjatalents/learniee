import { configDefaults, defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      "server-only": path.resolve(__dirname, "tests/stubs/empty.ts"),
    },
  },
  test: {
    setupFiles: ["tests/setup.ts"],
    fileParallelism: false,
    exclude: [...configDefaults.exclude, "tests/integration/**", "e2e/**"],
  },
});
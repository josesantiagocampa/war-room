import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    // Mirrors "paths": {"@/*": ["./*"]} in tsconfig.json. Vitest doesn't read
    // tsconfig paths on its own, so we repeat the mapping here.
    alias: {
      "@": path.resolve(__dirname),
    },
  },
  test: {
    // Only the unit tests. e2e/ holds Playwright tests, which need their own runner (npm run test:e2e).
    include: ["tests/**/*.test.ts"],
  },
});

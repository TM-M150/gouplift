import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Tests for the website's own code (lib/), next to what they test.
export default defineConfig({
  // Same "@/..." alias as tsconfig.json.
  resolve: {
    alias: [
      {
        find: /^@\//,
        replacement: fileURLToPath(new URL("./", import.meta.url)),
      },
    ],
  },
  test: {
    name: "web",
    environment: "edge-runtime",
    include: ["lib/**/*.test.ts"],
  },
});

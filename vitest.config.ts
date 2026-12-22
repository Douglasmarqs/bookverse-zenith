import { defineConfig } from "vitest/config";
import tsConfigPaths from "vite-tsconfig-paths";

/** Unit tests (`npm test`): plain logic in src/**, no browser, no Firebase. */
export default defineConfig({
  plugins: [tsConfigPaths({ projects: ["./tsconfig.json"] })],
  test: {
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    environment: "node",
  },
});

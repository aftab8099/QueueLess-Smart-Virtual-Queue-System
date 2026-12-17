import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Phase 9 frontend unit tests (Vitest + React Testing Library).
export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.js"],
    include: ["src/**/*.test.{js,jsx}"],
  },
});

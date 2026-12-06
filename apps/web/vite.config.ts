import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  // npm run setup writes .env.local at the repository root.
  envDir: fileURLToPath(new URL("../..", import.meta.url)),
  plugins: [react()],
});

import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { reactRouter } from "@react-router/dev/vite";

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  // npm run setup writes .env.local at the repository root.
  envDir: fileURLToPath(new URL("../..", import.meta.url)),
  plugins: [reactRouter()],
});

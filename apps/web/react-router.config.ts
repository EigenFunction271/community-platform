import type { Config } from "@react-router/dev/config";

export default {
  appDirectory: "src",
  // Server rendering stays on so resource routes such as
  // /.well-known/did.json run on the server. The community UI itself
  // renders on the client (see routes/community.tsx).
  ssr: true,
} satisfies Config;

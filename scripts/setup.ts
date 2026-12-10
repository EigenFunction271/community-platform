import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { argumentsFor, diagnostics, envFile, preset } from "./config.ts";

try {
  const args = argumentsFor(process.argv.slice(2), [
    "preset",
    "environment",
    "mode",
    "plan",
    "apply",
  ]);
  if (args.plan && args.apply) throw new Error("Choose --plan or --apply.");
  if (args.environment && args.environment !== "development")
    throw new Error(
      "This helper configures development only. Use docs/deployment.md for production.",
    );
  const previous = envFile();
  const selected = preset(
    args.preset ?? previous.VITE_PLATFORM_PRESET ?? "supabase",
  );
  const mode = args.mode ?? previous.VITE_PLATFORM_MODE ?? "preview";
  if (mode !== "preview" && mode !== "connected")
    throw new Error("Choose --mode=preview or --mode=connected.");
  if (
    previous.VITE_PLATFORM_PRESET &&
    previous.VITE_PLATFORM_PRESET !== selected
  )
    throw new Error(
      "A different preset is configured. Use a separate checkout. Backend switching requires migration.",
    );
  const values = {
    ...previous,
    VITE_PLATFORM_PRESET: selected,
    VITE_PLATFORM_MODE: mode,
  };
  const report = {
    ...diagnostics(values),
    environment: "development",
    changes: [
      "Write selected preset and mode to .env.local",
      "Record setup state in .setup/state.json",
    ],
    externalResourcesCreated: false,
  };
  if (args.apply) {
    const old = existsSync(".env.local")
      ? readFileSync(".env.local", "utf8")
      : "";
    const lines = old
      .split("\n")
      .filter((line) => !/^VITE_PLATFORM_(PRESET|MODE)=/.test(line));
    const next =
      `VITE_PLATFORM_PRESET=${selected}\nVITE_PLATFORM_MODE=${mode}\n${lines.join("\n")}`.trimEnd() +
      "\n";
    if (old !== next) writeFileSync(".env.local", next, { mode: 0o600 });
    mkdirSync(".setup", { recursive: true });
    writeFileSync(
      ".setup/state.json",
      JSON.stringify(
        {
          version: 1,
          preset: selected,
          environment: "development",
          mode,
          completed_steps: ["local_configuration"],
          pending_steps:
            mode === "connected"
              ? [
                  "provider_configuration",
                  "schema_deployment",
                  "verified_sign_in",
                  "owner_bootstrap",
                  "config_apply",
                ]
              : ["edit_community_config"],
          externalResourcesCreated: false,
        },
        null,
        2,
      ) + "\n",
      { mode: 0o600 },
    );
  }
  console.log(JSON.stringify({ ...report, applied: !!args.apply }, null, 2));
} catch (e) {
  console.error(
    JSON.stringify({
      state: "error",
      message: e instanceof Error ? e.message : "Setup failed.",
    }),
  );
  process.exitCode = 1;
}

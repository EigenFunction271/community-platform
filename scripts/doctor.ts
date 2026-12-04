import { argumentsFor, diagnostics, envFile } from "./config.ts";
try {
  const args = argumentsFor(process.argv.slice(2), ["json"]);
  const report = diagnostics({
    ...envFile(),
    ...Object.fromEntries(
      Object.entries(process.env).filter(
        ([k, v]) => k.startsWith("VITE_") && v !== undefined,
      ),
    ),
  } as Record<string, string>);
  console.log(
    args.json
      ? JSON.stringify(report, null, 2)
      : [
          `Preset: ${report.preset}`,
          `Mode: ${report.mode}`,
          `State: ${report.state}`,
          `Target: ${report.target ?? "local browser preview"}`,
          ...report.missing.map((key) => `Missing: ${key}`),
          ...report.errors,
          "This checks configuration. It does not verify sign-in or deployed schema.",
        ].join("\n"),
  );
  if (report.missing.length || report.errors.length) process.exitCode = 1;
} catch (e) {
  console.error(
    JSON.stringify({
      state: "error",
      message: e instanceof Error ? e.message : "Diagnostics failed.",
    }),
  );
  process.exitCode = 1;
}

import { spawnSync } from "node:child_process";
import { argumentsFor, diagnostics, envFile, preset } from "./config.ts";
try {
  const args = argumentsFor(process.argv.slice(2), ["preset"]);
  const configured = diagnostics(envFile()).preset;
  const selected = preset(args.preset ?? configured);
  if (selected !== configured)
    throw new Error("The requested preset does not match this checkout.");
  for (const command of [
    ["run", "check"],
    ["test"],
    ["run", "doctor", "--", "--json"],
  ]) {
    const result = spawnSync("npm", command, {
      stdio: "inherit",
      env: process.env,
    });
    if (result.status !== 0)
      throw new Error(`Verification failed: npm ${command.join(" ")}`);
  }
  console.log(
    JSON.stringify({
      state: "local_checks_passed",
      preset: selected,
      liveConnectionVerified: false,
      next: "Follow the selected backend guide for deployed schema, sign-in, and owner checks.",
    }),
  );
} catch (e) {
  console.error(e instanceof Error ? e.message : "Verification failed.");
  process.exitCode = 1;
}

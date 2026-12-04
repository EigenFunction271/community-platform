import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
const directory = mkdtempSync(join(tmpdir(), "community-sql-"));
function run(cmd: string, args: string[], input?: string) {
  const result = spawnSync(cmd, args, { encoding: "utf8", input });
  if (result.status !== 0)
    throw new Error(
      `${cmd} failed: ${result.stderr || result.stdout || result.error}`,
    );
  return result.stdout;
}
try {
  run("initdb", ["-D", join(directory, "data"), "-A", "trust", "--no-locale"]);
  run("pg_ctl", [
    "-D",
    join(directory, "data"),
    "-l",
    join(directory, "server.log"),
    "-o",
    `-k ${directory} -p 55483 -c listen_addresses=''`,
    "-w",
    "start",
  ]);
  const migration = readFileSync(
    new URL(
      "../supabase/migrations/20261204112734_community_foundation.sql",
      import.meta.url,
    ),
    "utf8",
  );
  const assertions = readFileSync(
    new URL("../tests/sql/settings.sql", import.meta.url),
    "utf8",
  );
  run(
    "psql",
    ["-h", directory, "-p", "55483", "-d", "postgres", "-v", "ON_ERROR_STOP=1"],
    `
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key, email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    ${migration}
    ${assertions}
  `,
  );
  console.log(
    "PASS: real Postgres owner, privileges, validation, draft isolation, and stale-write checks.",
  );
  console.log(
    "Supabase Auth and PostgREST were simulated at the database boundary, not exercised as live services.",
  );
} finally {
  spawnSync(
    "pg_ctl",
    ["-D", join(directory, "data"), "-m", "immediate", "-w", "stop"],
    { stdio: "ignore" },
  );
  rmSync(directory, { recursive: true, force: true });
}

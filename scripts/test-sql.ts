import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn, spawnSync } from "node:child_process";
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
  const folder = new URL("../supabase/migrations/", import.meta.url);
  const migration = readdirSync(folder)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => readFileSync(new URL(f, folder), "utf8"))
    .join("\n");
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
    create role service_role;
    create schema auth;
    create table auth.users (id uuid primary key, email_confirmed_at timestamptz, email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role',true),''),'authenticated') $$;
    grant usage on schema auth to anon, authenticated;
    ${migration}
    ${assertions}
    ${readFileSync(new URL("../tests/sql/features.sql", import.meta.url), "utf8")}
    ${readFileSync(new URL("../tests/sql/portable.sql", import.meta.url), "utf8")}
    ${readFileSync(new URL("../tests/sql/event-space.sql", import.meta.url), "utf8")}
    ${readFileSync(new URL("../tests/sql/appearance.sql", import.meta.url), "utf8")}
    ${readFileSync(new URL("../tests/sql/engagement.sql", import.meta.url), "utf8")}
    ${readFileSync(new URL("../tests/sql/config-file.sql", import.meta.url), "utf8")}
    ${readFileSync(new URL("../tests/sql/engagement-review.sql", import.meta.url), "utf8")}
  `,
  );
  // Hold an UPDATE briefly so both publishers reach the same revision without the lock.
  const args = [
    "-h",
    directory,
    "-p",
    "55483",
    "-d",
    "postgres",
    "-v",
    "ON_ERROR_STOP=1",
    "-At",
  ];
  const before = Number(
    run("psql", [
      ...args,
      "-c",
      "select revision from private.community_settings where singleton;",
    ]).trim(),
  );
  const config = run("psql", [
    ...args,
    "-c",
    "select config from private.community_settings where singleton;",
  ])
    .trim()
    .replaceAll("'", "''");
  run(
    "psql",
    args,
    `create function private.test_pause_config() returns trigger language plpgsql as $$ begin perform pg_sleep(0.2); return new; end; $$;
    create trigger test_pause_config before update on private.community_settings for each row execute function private.test_pause_config();`,
  );
  await Promise.all(
    [0, 1].map(
      () =>
        new Promise<void>((resolve, reject) => {
          const child = spawn("psql", args, {
            stdio: ["pipe", "ignore", "pipe"],
          });
          let error = "";
          child.stderr.on("data", (data) => (error += data));
          child.on("error", reject);
          child.on("exit", (code) =>
            code === 0 ? resolve() : reject(new Error(error)),
          );
          child.stdin.end(
            `set role service_role; select public.community_apply_config('${config}'::jsonb);`,
          );
        }),
    ),
  );
  const after = Number(
    run("psql", [
      ...args,
      "-c",
      "select revision from private.community_settings where singleton;",
    ]).trim(),
  );
  if (after !== before + 2)
    throw new Error("Concurrent configuration publications lost a revision.");
  console.log(
    "PASS: Postgres settings, membership, privacy, events, attendance, reviewed imports, event spaces, note audiences, engagement, chat links, config file apply, and permissions.",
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

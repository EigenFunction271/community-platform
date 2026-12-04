import { randomBytes, createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
const path = ".bootstrap-secret";
const secret = existsSync(path)
  ? readFileSync(path, "utf8").trim()
  : randomBytes(32).toString("hex");
if (!/^[a-f0-9]{64}$/.test(secret))
  throw new Error(
    "The existing bootstrap secret is invalid. Preserve it and investigate before replacing it.",
  );
if (!existsSync(path))
  writeFileSync(path, secret + "\n", { mode: 0o600, flag: "wx" });
const hash = createHash("sha256").update(secret).digest("hex");
mkdirSync(".setup", { recursive: true });
writeFileSync(
  ".setup/bootstrap-supabase.sql",
  `update private.installation set bootstrap_hash = '${hash}' where singleton and owner_id is null;\n`,
  { mode: 0o600 },
);
writeFileSync(
  ".setup/bootstrap-convex.env",
  `COMMUNITY_BOOTSTRAP_HASH=${hash}\n`,
  { mode: 0o600 },
);
console.log("Secret saved in .bootstrap-secret. It was not printed.");
console.log(
  "Supabase: run the SQL in .setup/bootstrap-supabase.sql on the intended project.",
);
console.log(
  "Convex: set the server environment value from .setup/bootstrap-convex.env.",
);
console.log(
  "After verified sign-in, enter the local secret in the owner setup form.",
);

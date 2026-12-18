/**
 * Dual-path Supabase Migration Runner
 * Path A: Supabase Management API (requires SUPABASE_ACCESS_TOKEN + SUPABASE_PROJECT_REF)
 * Path B: Direct PostgreSQL connection via supabase CLI (isolated runner only)
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const target = process.argv[2] ?? "client";
const migrationsDir = resolve(
  process.cwd(),
  "supabase",
  target === "control-plane" ? "control-plane" : "client",
  "migrations"
);

const files = readdirSync(migrationsDir)
  .filter((f) => f.endsWith(".sql"))
  .sort();

console.log(`Found ${files.length} migration(s) in ${migrationsDir}:`);
for (const file of files) {
  console.log(`  - ${file}`);
}

const accessToken = process.env.SUPABASE_ACCESS_TOKEN;
const projectRef = process.env.SUPABASE_PROJECT_REF;

if (!accessToken || !projectRef) {
  console.log(
    "Dry-run complete. Set SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_REF to execute via Management API."
  );
  process.exit(0);
}

for (const file of files) {
  const sql = readFileSync(join(migrationsDir, file), "utf8");
  const res = await fetch(
    `https://api.supabase.com/v1/projects/${projectRef}/database/query`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query: sql }),
    }
  );
  if (!res.ok) {
    const errText = await res.text();
    console.error(`Migration ${file} failed (${res.status}): ${errText}`);
    process.exit(1);
  }
  console.log(`Applied ${file}`);
}

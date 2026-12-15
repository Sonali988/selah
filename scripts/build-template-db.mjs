// Builds an empty database with the current schema. The installed app copies it on first launch.
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const out = path.resolve("dist-server", "template.db");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.rmSync(out, { force: true });

execSync("npx prisma db push --skip-generate", {
  stdio: "inherit",
  env: { ...process.env, DATABASE_URL: `file:${out}` },
});
console.log(`Template database: ${out}`);

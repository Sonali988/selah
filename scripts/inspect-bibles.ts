import fs from "fs";
import path from "path";
import { DatabaseSync } from "node:sqlite";

const dir = path.join(process.cwd(), "data", "bibles");
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".sqlite"))) {
  const db = new DatabaseSync(path.join(dir, f), { readOnly: true });
  console.log("\n===", f, "===");
  const tables = db
    .prepare(`SELECT name, sql FROM sqlite_master WHERE type='table' ORDER BY name`)
    .all() as { name: string; sql: string }[];
  for (const t of tables) {
    if (t.name.startsWith("sqlite_")) continue;
    console.log(t.name, ":", db.prepare(`PRAGMA table_info(${t.name})`).all());
  }
}
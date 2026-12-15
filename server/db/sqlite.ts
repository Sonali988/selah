import fs from "fs";
import path from "path";
import type { SqlJsStatic } from "sql.js";

type Param = string | number | null;
type Row = Record<string, unknown>;

export interface ReadonlyStatement {
  get(...params: Param[]): Row | undefined;
  all(...params: Param[]): Row[];
}

export interface ReadonlyDb {
  prepare(sql: string): ReadonlyStatement;
}

// node:sqlite needs Node 22.5+; the packaged app runs on Electron's Node 20, which uses sql.js instead.
let nodeSqlite: typeof import("node:sqlite") | null | undefined;
let sqlJs: SqlJsStatic | null = null;

function loadNodeSqlite(): typeof import("node:sqlite") | null {
  if (nodeSqlite === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      nodeSqlite = require("node:sqlite") as typeof import("node:sqlite");
    } catch {
      nodeSqlite = null;
    }
  }
  return nodeSqlite;
}

/** Call once before opening Bibles. */
export async function initSqlite(): Promise<void> {
  if (loadNodeSqlite() || sqlJs) return;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const initSqlJs = require("sql.js") as (opts: { locateFile: (f: string) => string }) => Promise<SqlJsStatic>;
  const distDir = path.dirname(require.resolve("sql.js"));
  sqlJs = await initSqlJs({ locateFile: (f) => path.join(distDir, f) });
}

export function openReadonly(file: string): ReadonlyDb {
  const native = loadNodeSqlite();
  if (native) return new native.DatabaseSync(file, { readOnly: true }) as unknown as ReadonlyDb;
  if (!sqlJs) throw new Error("initSqlite() must run before opening a database");

  const db = new sqlJs.Database(fs.readFileSync(file));
  return {
    prepare(sql) {
      const all = (...params: Param[]): Row[] => {
        const stmt = db.prepare(sql);
        try {
          stmt.bind(params);
          const rows: Row[] = [];
          while (stmt.step()) rows.push(stmt.getAsObject());
          return rows;
        } finally {
          stmt.free();
        }
      };
      return { all, get: (...params) => all(...params)[0] };
    },
  };
}

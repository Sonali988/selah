import { spawn, type SpawnOptions } from "child_process";
import path from "path";
import { config } from "../config";

export type TranscriptionMode = "local" | "wsl";

let runtimeMode: TranscriptionMode | null = null;

export function setRuntimeTranscriptionMode(mode: TranscriptionMode | null): void {
  runtimeMode = mode;
}

export function getEffectiveTranscriptionMode(): TranscriptionMode {
  return runtimeMode ?? config.transcriptionMode;
}

/** Convert `C:\proj\python` → `/mnt/c/proj/python` for WSL. */
export function toWslPath(winPath: string): string {
  const resolved = path.resolve(winPath).replace(/\\/g, "/");
  const match = /^([A-Za-z]):\//.exec(resolved);
  if (match) {
    return `/mnt/${match[1]!.toLowerCase()}/${resolved.slice(3)}`;
  }
  return resolved;
}

export interface PythonSpawnArgs {
  scriptRelative: string;
  scriptArgs: string[];
}

export function spawnPython(
  { scriptRelative, scriptArgs }: PythonSpawnArgs,
  options?: Pick<SpawnOptions, "cwd"> & { mode?: TranscriptionMode }
): ReturnType<typeof spawn> {
  const mode = options?.mode ?? getEffectiveTranscriptionMode();
  const scriptPath = path.join(config.pythonDir, scriptRelative);

  if (mode === "wsl") {
    const scriptWsl = toWslPath(scriptPath);
    const cwdOpt = options?.cwd;
    const cwd =
      typeof cwdOpt === "string" ? cwdOpt : cwdOpt instanceof URL ? cwdOpt.pathname : config.pythonDir;
    const cwdWsl = toWslPath(cwd);
    const quotedArgs = scriptArgs.map((a) => `'${a.replace(/'/g, "'\\''")}'`).join(" ");
    const cmd = `cd '${cwdWsl}' && python3 '${scriptWsl}' ${quotedArgs}`;
    const wslArgs = config.wslDistro
      ? ["-d", config.wslDistro, "-e", "bash", "-lc", cmd]
      : ["-e", "bash", "-lc", cmd];
    return spawn("wsl", wslArgs, { cwd: config.pythonDir });
  }

  const args = [scriptPath, ...scriptArgs];
  return spawn(config.pythonBin, args, { cwd: options?.cwd ?? config.pythonDir, ...options });
}

function runCheckWithMode(mode: TranscriptionMode): Promise<{ ok: boolean; raw: string }> {
  return new Promise((resolve) => {
    const child = spawnPython({ scriptRelative: "check_deps.py", scriptArgs: [] }, { mode });
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (d: Buffer) => {
      stdout += d.toString();
    });
    child.stderr?.on("data", (d: Buffer) => {
      stderr += d.toString();
    });
    child.on("close", () => {
      const raw = stdout.trim() || stderr.trim();
      try {
        const parsed = JSON.parse(raw) as { ok: boolean };
        resolve({ ok: Boolean(parsed.ok), raw });
      } catch {
        resolve({ ok: false, raw: raw || "Could not run Python check_deps.py" });
      }
    });
    child.on("error", (err) => {
      resolve({ ok: false, raw: err.message });
    });
  });
}

export function runPythonCheckForMode(mode: TranscriptionMode): Promise<{ ok: boolean; raw: string }> {
  return runCheckWithMode(mode);
}

export function runPythonCheck(): Promise<{ ok: boolean; raw: string }> {
  return runCheckWithMode(getEffectiveTranscriptionMode());
}
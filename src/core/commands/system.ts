import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const OUTPUT_CAP = 200_000;

type SystemWhichParams = {
  bins: string[];
};

type SystemRunParams = {
  command: string[];
  rawCommand?: string | null;
  cwd?: string | null;
  env?: Record<string, string>;
  timeoutMs?: number | null;
};

export function resolveExecutable(bin: string, env?: Record<string, string>) {
  if (bin.includes("/") || bin.includes("\\")) {
    return null;
  }
  const pathEnv = env?.PATH ?? process.env.PATH ?? "";
  const pathDirs = pathEnv.split(path.delimiter).filter(Boolean);
  const extensions =
    process.platform === "win32"
      ? (process.env.PATHEXT ?? ".EXE;.CMD;.BAT;.COM")
          .split(";")
          .map((ext) => ext.toLowerCase())
      : [""];
  for (const dir of pathDirs) {
    for (const ext of extensions) {
      const candidate = path.join(dir, bin + ext);
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
  }
  return null;
}

export function decodeParams<T>(raw: unknown): T {
  if (typeof raw === "string") {
    return JSON.parse(raw) as T;
  }
  if (raw && typeof raw === "object") {
    return raw as T;
  }
  throw new Error("INVALID_REQUEST: params required");
}

export async function handleSystemWhich(raw: unknown): Promise<unknown> {
  const params = decodeParams<SystemWhichParams>(raw);
  if (!Array.isArray(params.bins)) {
    throw new Error("INVALID_REQUEST: bins required");
  }
  const found: Record<string, string> = {};
  for (const bin of params.bins.map((v) => String(v).trim()).filter(Boolean)) {
    const resolved = resolveExecutable(bin);
    if (resolved) {
      found[bin] = resolved;
    }
  }
  return { bins: found };
}

export async function handleSystemRun(raw: unknown): Promise<unknown> {
  const params = decodeParams<SystemRunParams>(raw);
  const argv = Array.isArray(params.command) ? params.command.map((v) => String(v)) : [];
  if (argv.length === 0 && !params.rawCommand) {
    throw new Error("INVALID_REQUEST: command required");
  }

  const timeoutMs =
    typeof params.timeoutMs === "number" && Number.isFinite(params.timeoutMs)
      ? Math.max(1, params.timeoutMs)
      : 30_000;

  const rawCommand = typeof params.rawCommand === "string" ? params.rawCommand.trim() : "";
  const env = params.env ? { ...process.env, ...params.env } : process.env;

  const spawnCommand =
    rawCommand && process.platform === "win32"
      ? ["cmd.exe", "/d", "/s", "/c", rawCommand]
      : rawCommand
        ? [process.env.SHELL || "sh", "-lc", rawCommand]
        : argv;

  return await new Promise<{
    exitCode?: number;
    timedOut: boolean;
    success: boolean;
    stdout: string;
    stderr: string;
    error?: string | null;
  }>((resolve) => {
    let stdout = "";
    let stderr = "";
    let bytes = 0;
    let timedOut = false;
    let settled = false;

    const executable = spawnCommand[0];
    if (!executable) {
      throw new Error("INVALID_REQUEST: command required");
    }

    const child = spawn(executable, spawnCommand.slice(1), {
      cwd: params.cwd?.trim() || undefined,
      env,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    }) as ChildProcessWithoutNullStreams;

    child.stdin.end();

    const onChunk = (chunk: Buffer, target: "stdout" | "stderr") => {
      if (bytes >= OUTPUT_CAP) {
        return;
      }
      const remaining = OUTPUT_CAP - bytes;
      const slice = chunk.length > remaining ? chunk.subarray(0, remaining) : chunk;
      bytes += slice.length;
      const text = slice.toString("utf8");
      if (target === "stdout") {
        stdout += text;
      } else {
        stderr += text;
      }
    };

    child.stdout.on("data", (buf: Buffer) => onChunk(buf, "stdout"));
    child.stderr.on("data", (buf: Buffer) => onChunk(buf, "stderr"));

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
    }, timeoutMs);

    child.on("error", (err: Error) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve({
        timedOut,
        success: false,
        stdout,
        stderr,
        error: String(err),
      });
    });

    child.on("close", (code: number | null) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve({
        exitCode: code === null ? undefined : code,
        timedOut,
        success: code === 0 && !timedOut,
        stdout,
        stderr,
        error: null,
      });
    });
  });
}

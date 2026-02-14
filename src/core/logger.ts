import fs from "node:fs";
import path from "node:path";

const MAX_LOG_BYTES = 5 * 1024 * 1024;

export type Logger = {
  debug: (msg: string, meta?: unknown) => void;
  info: (msg: string, meta?: unknown) => void;
  warn: (msg: string, meta?: unknown) => void;
  error: (msg: string, meta?: unknown) => void;
};

function normalizeMeta(meta?: unknown): string {
  if (meta === undefined) {
    return "";
  }
  try {
    return ` ${JSON.stringify(meta)}`;
  } catch {
    return ` ${String(meta)}`;
  }
}

function rotateIfNeeded(filePath: string) {
  try {
    const stat = fs.statSync(filePath);
    if (stat.size < MAX_LOG_BYTES) {
      return;
    }
    const prev = `${filePath}.1`;
    if (fs.existsSync(prev)) {
      fs.unlinkSync(prev);
    }
    fs.renameSync(filePath, prev);
  } catch {
    // ignore best-effort rotate failures
  }
}

export function createLogger(logDir: string): Logger {
  fs.mkdirSync(logDir, { recursive: true });
  const filePath = path.join(logDir, "win-node.log");

  const write = (level: string, msg: string, meta?: unknown) => {
    const line = `${new Date().toISOString()} ${level} ${msg}${normalizeMeta(meta)}\n`;
    rotateIfNeeded(filePath);
    fs.appendFileSync(filePath, line, "utf8");
    if (level === "ERROR" || level === "WARN") {
      process.stderr.write(line);
    } else {
      process.stdout.write(line);
    }
  };

  return {
    debug: (msg, meta) => write("DEBUG", msg, meta),
    info: (msg, meta) => write("INFO", msg, meta),
    warn: (msg, meta) => write("WARN", msg, meta),
    error: (msg, meta) => write("ERROR", msg, meta),
  };
}

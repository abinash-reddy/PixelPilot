type Level = "debug" | "info" | "warn" | "error";

const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const threshold = ORDER[(process.env.LOG_LEVEL as Level) ?? "info"] ?? 20;

function emit(level: Level, scope: string, message: string, data?: Record<string, unknown>) {
  if (ORDER[level] < threshold) return;
  const line = JSON.stringify({ t: new Date().toISOString(), level, scope, message, ...data });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

/** Structured, single-line JSON logs. Never pass secrets or full prompts as data. */
export function createLogger(scope: string) {
  return {
    debug: (message: string, data?: Record<string, unknown>) => emit("debug", scope, message, data),
    info: (message: string, data?: Record<string, unknown>) => emit("info", scope, message, data),
    warn: (message: string, data?: Record<string, unknown>) => emit("warn", scope, message, data),
    error: (message: string, data?: Record<string, unknown>) => emit("error", scope, message, data),
  };
}

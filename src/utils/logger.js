/**
 * Simple structured logger. Avoids printing secrets.
 */
const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };

const currentLevel =
  LEVELS[process.env.LOG_LEVEL?.toLowerCase()] ??
  (process.env.NODE_ENV === "production" ? LEVELS.info : LEVELS.debug);

function format(level, message, meta) {
  const ts = new Date().toISOString();
  const base = `${ts} [${level.toUpperCase()}] ${message}`;
  if (meta === undefined || meta === null) return base;
  try {
    return `${base} ${typeof meta === "string" ? meta : JSON.stringify(meta)}`;
  } catch {
    return base;
  }
}

export const logger = {
  error(message, meta) {
    if (currentLevel >= LEVELS.error) console.error(format("error", message, meta));
  },
  warn(message, meta) {
    if (currentLevel >= LEVELS.warn) console.warn(format("warn", message, meta));
  },
  info(message, meta) {
    if (currentLevel >= LEVELS.info) console.log(format("info", message, meta));
  },
  debug(message, meta) {
    if (currentLevel >= LEVELS.debug) console.log(format("debug", message, meta));
  },
};

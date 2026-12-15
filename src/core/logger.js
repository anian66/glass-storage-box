/**
 * src/core/logger.js — 统一分级日志与安全执行工具
 */

export const LOG_LEVELS = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
};

const PREFIX = '[玻璃收纳盒]';
let currentLevel = LOG_LEVELS.warn;
let errorSink = null;

export function setLogLevel(level) {
  if (typeof level === 'string' && level in LOG_LEVELS) {
    currentLevel = LOG_LEVELS[level];
  } else if (typeof level === 'number') {
    currentLevel = level;
  }
}

export function getLogLevel() {
  return currentLevel;
}

export function setErrorSink(fn) {
  errorSink = typeof fn === 'function' ? fn : null;
}

export function createLogger(scope = 'core') {
  const tag = `${PREFIX}[${scope}]`;
  return {
    debug(...args) {
      if (currentLevel <= LOG_LEVELS.debug) console.debug(tag, ...args);
    },
    info(...args) {
      if (currentLevel <= LOG_LEVELS.info) console.info(tag, ...args);
    },
    warn(...args) {
      if (currentLevel <= LOG_LEVELS.warn) console.warn(tag, ...args);
    },
    error(message, err = null, meta = null) {
      if (currentLevel <= LOG_LEVELS.error) {
        if (err !== null && err !== undefined) console.error(tag, message, err);
        else console.error(tag, message);
      }
      if (errorSink) {
        try {
          errorSink(scope, String(message || ''), err, meta);
        } catch (_) {}
      }
    },
  };
}

export function safeCall(scope, fn, fallback = undefined) {
  try {
    return fn();
  } catch (err) {
    const log = createLogger(scope);
    log.debug('safeCall caught error', err);
    return fallback;
  }
}

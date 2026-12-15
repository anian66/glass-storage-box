/**
 * src/core/serviceBridge.js — 零依赖跨层命令桥接（彻底消除下层模块向上 import 的循环依赖）
 */
import { createLogger } from './logger.js';

const log = createLogger('serviceBridge');
const actionMap = new Map();

export function registerAction(name, fn) {
  if (!name || typeof fn !== 'function') return () => {};
  actionMap.set(name, fn);
  return () => {
    if (actionMap.get(name) === fn) actionMap.delete(name);
  };
}

export function registerActions(entries = {}) {
  const disposers = [];
  for (const [name, fn] of Object.entries(entries)) {
    disposers.push(registerAction(name, fn));
  }
  return () => {
    for (const off of disposers) off();
  };
}

export function invokeAction(name, ...args) {
  const fn = actionMap.get(name);
  if (typeof fn !== 'function') {
    log.debug(`未注册的命令: ${name}`);
    return undefined;
  }
  return fn(...args);
}

export function hasAction(name) {
  return actionMap.has(name);
}

export function clearActions() {
  actionMap.clear();
}

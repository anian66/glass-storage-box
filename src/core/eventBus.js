/**
 * src/core/eventBus.js — 轻量级、异常隔离的模块事件总线
 */
import { createLogger } from './logger.js';

const log = createLogger('eventBus');

export class EventBus {
  constructor() {
    this._listeners = new Map();
  }

  on(event, handler) {
    if (!event || typeof handler !== 'function') return () => {};
    let set = this._listeners.get(event);
    if (!set) {
      set = new Set();
      this._listeners.set(event, set);
    }
    set.add(handler);
    return () => this.off(event, handler);
  }

  once(event, handler) {
    if (!event || typeof handler !== 'function') return () => {};
    const wrapper = (payload) => {
      this.off(event, wrapper);
      return handler(payload);
    };
    return this.on(event, wrapper);
  }

  off(event, handler) {
    const set = this._listeners.get(event);
    if (!set) return;
    set.delete(handler);
    if (set.size === 0) this._listeners.delete(event);
  }

  emit(event, payload) {
    const set = this._listeners.get(event);
    if (!set || set.size === 0) return [];
    const results = [];
    for (const handler of Array.from(set)) {
      try {
        results.push(handler(payload));
      } catch (err) {
        log.error(`事件 "${event}" 处理器执行异常`, err);
      }
    }
    return results;
  }

  listenerCount(event) {
    return this._listeners.get(event)?.size || 0;
  }

  clear(event) {
    if (event) this._listeners.delete(event);
    else this._listeners.clear();
  }
}

export const eventBus = new EventBus();

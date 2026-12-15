/**
 * src/core/lifecycle.js — 统一生命周期管理（监听器、观察器、定时器、rAF、AbortController）
 */
import { createLogger } from './logger.js';

const log = createLogger('lifecycle');

export class LifecycleManager {
  constructor(timerHost = globalThis) {
    this._host = timerHost || globalThis;
    this._disposed = false;
    this._timeouts = new Set();
    this._intervals = new Set();
    this._rafs = new Set();
    this._observers = new Set();
    this._listeners = [];
    this._abortControllers = new Set();
    this._cleanups = [];
  }

  get isDisposed() {
    return this._disposed;
  }

  reset(timerHost) {
    if (timerHost) this._host = timerHost;
    this._disposed = false;
  }

  setTimeout(fn, ms) {
    if (this._disposed || typeof fn !== 'function') return null;
    const id = this._host.setTimeout(() => {
      this._timeouts.delete(id);
      if (this._disposed) return;
      try {
        fn();
      } catch (err) {
        log.error('setTimeout 回调异常', err);
      }
    }, ms);
    this._timeouts.add(id);
    return id;
  }

  clearTimeout(id) {
    if (id == null) return;
    this._timeouts.delete(id);
    try {
      this._host.clearTimeout(id);
    } catch (_) {}
  }

  setInterval(fn, ms) {
    if (this._disposed || typeof fn !== 'function') return null;
    const id = this._host.setInterval(() => {
      if (this._disposed) return;
      try {
        fn();
      } catch (err) {
        log.error('setInterval 回调异常', err);
      }
    }, ms);
    this._intervals.add(id);
    return id;
  }

  clearInterval(id) {
    if (id == null) return;
    this._intervals.delete(id);
    try {
      this._host.clearInterval(id);
    } catch (_) {}
  }

  requestAnimationFrame(fn) {
    if (this._disposed || typeof fn !== 'function') return null;
    const rafFn = typeof this._host.requestAnimationFrame === 'function'
      ? this._host.requestAnimationFrame.bind(this._host)
      : (cb) => this._host.setTimeout(cb, 16);
    const id = rafFn((ts) => {
      this._rafs.delete(id);
      if (this._disposed) return;
      try {
        fn(ts);
      } catch (err) {
        log.error('requestAnimationFrame 回调异常', err);
      }
    });
    this._rafs.add(id);
    return id;
  }

  cancelAnimationFrame(id) {
    if (id == null) return;
    this._rafs.delete(id);
    try {
      if (typeof this._host.cancelAnimationFrame === 'function') {
        this._host.cancelAnimationFrame(id);
      } else {
        this._host.clearTimeout(id);
      }
    } catch (_) {}
  }

  trackObserver(observer) {
    if (!observer || typeof observer.disconnect !== 'function') return observer;
    if (this._disposed) {
      try { observer.disconnect(); } catch (_) {}
      return observer;
    }
    this._observers.add(observer);
    return observer;
  }

  untrackObserver(observer) {
    if (!observer) return;
    this._observers.delete(observer);
    try { observer.disconnect(); } catch (_) {}
  }

  addEventListener(target, type, handler, options) {
    if (this._disposed || !target || typeof target.addEventListener !== 'function') {
      return () => {};
    }
    target.addEventListener(type, handler, options);
    const record = { target, type, handler, options };
    this._listeners.push(record);
    return () => {
      const idx = this._listeners.indexOf(record);
      if (idx >= 0) this._listeners.splice(idx, 1);
      try {
        target.removeEventListener(type, handler, options);
      } catch (_) {}
    };
  }

  createAbortController() {
    const Ctor = this._host.AbortController || globalThis.AbortController;
    if (typeof Ctor !== 'function') return null;
    const ctrl = new Ctor();
    if (this._disposed) {
      try { ctrl.abort(); } catch (_) {}
      return ctrl;
    }
    this._abortControllers.add(ctrl);
    return ctrl;
  }

  onDispose(fn) {
    if (typeof fn !== 'function') return () => {};
    if (this._disposed) {
      try { fn(); } catch (_) {}
      return () => {};
    }
    this._cleanups.push(fn);
    return () => {
      const idx = this._cleanups.indexOf(fn);
      if (idx >= 0) this._cleanups.splice(idx, 1);
    };
  }

  getStats() {
    return {
      disposed: this._disposed,
      timeouts: this._timeouts.size,
      intervals: this._intervals.size,
      rafs: this._rafs.size,
      observers: this._observers.size,
      listeners: this._listeners.length,
      abortControllers: this._abortControllers.size,
      cleanups: this._cleanups.length,
    };
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;

    for (const id of this._timeouts) {
      try { this._host.clearTimeout(id); } catch (_) {}
    }
    this._timeouts.clear();

    for (const id of this._intervals) {
      try { this._host.clearInterval(id); } catch (_) {}
    }
    this._intervals.clear();

    for (const id of this._rafs) {
      try {
        if (typeof this._host.cancelAnimationFrame === 'function') {
          this._host.cancelAnimationFrame(id);
        } else {
          this._host.clearTimeout(id);
        }
      } catch (_) {}
    }
    this._rafs.clear();

    for (const obs of this._observers) {
      try { obs.disconnect(); } catch (_) {}
    }
    this._observers.clear();

    for (const { target, type, handler, options } of this._listeners) {
      try { target.removeEventListener(type, handler, options); } catch (_) {}
    }
    this._listeners.length = 0;

    for (const ctrl of this._abortControllers) {
      try { ctrl.abort(); } catch (_) {}
    }
    this._abortControllers.clear();

    for (const fn of this._cleanups.splice(0).reverse()) {
      try { fn(); } catch (err) { log.error('dispose 钩子异常', err); }
    }
  }
}

export const lifecycle = new LifecycleManager();

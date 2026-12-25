import { SSE_HEARTBEAT_MS } from '../config/constants.js';

/**
 * Lightweight in-memory Server-Sent Events registry keyed by payment reference.
 * Ready for Phase 6 live payment status updates.
 */
class SseRegistry {
  #channels = new Map();

  register(key, res, { heartbeatMs = SSE_HEARTBEAT_MS } = {}) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const heartbeat = setInterval(() => {
      if (!res.writableEnded) {
        res.write(': heartbeat\n\n');
      }
    }, heartbeatMs);
    heartbeat.unref?.();

    const entry = { res, heartbeat };
    if (!this.#channels.has(key)) {
      this.#channels.set(key, new Set());
    }
    this.#channels.get(key).add(entry);

    const cleanup = () => {
      clearInterval(heartbeat);
      const set = this.#channels.get(key);
      if (!set) return;
      set.delete(entry);
      if (set.size === 0) {
        this.#channels.delete(key);
      }
    };

    res.on('close', cleanup);
    return cleanup;
  }

  sendEvent(key, eventName, data) {
    const set = this.#channels.get(key);
    if (!set) return 0;

    const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
    let sent = 0;

    for (const { res } of set) {
      if (!res.writableEnded) {
        res.write(payload);
        sent += 1;
      }
    }

    return sent;
  }

  close(key) {
    const set = this.#channels.get(key);
    if (!set) return;

    for (const { res, heartbeat } of [...set]) {
      clearInterval(heartbeat);
      if (!res.writableEnded) {
        res.end();
      }
    }
    this.#channels.delete(key);
  }

  closeAll() {
    for (const key of [...this.#channels.keys()]) {
      this.close(key);
    }
  }

  size(key) {
    if (key !== undefined) {
      return this.#channels.get(key)?.size ?? 0;
    }
    let total = 0;
    for (const set of this.#channels.values()) {
      total += set.size;
    }
    return total;
  }
}

export const sseRegistry = new SseRegistry();

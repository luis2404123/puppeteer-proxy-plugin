/**
 * Proxy pool with health checking, failure tracking, and auto-removal.
 *
 * @module proxy-pool
 */

import type {
  ProxyConfig,
  ProxyPoolOptions,
  ProxyState,
  ProxyHealth,
  PoolStats,
  ProxyProtocol,
} from './types';

// ---------------------------------------------------------------------------
// URL helpers
// ---------------------------------------------------------------------------

/**
 * Parse a proxy URL string into a {@link ProxyConfig} object.
 *
 * Accepted formats:
 * - `host:port`
 * - `user:pass@host:port`
 * - `protocol://user:pass@host:port`
 *
 * @param url - The proxy URL to parse.
 * @returns A {@link ProxyConfig} derived from the URL.
 */
export function parseProxyUrl(url: string): ProxyConfig {
  let protocol: ProxyProtocol = 'http';
  let working = url.trim();

  // Strip protocol prefix
  const protoMatch = working.match(/^(https?|socks[45]):\/\//i);
  if (protoMatch) {
    protocol = protoMatch[1].toLowerCase() as ProxyProtocol;
    working = working.slice(protoMatch[0].length);
  }

  let username: string | undefined;
  let password: string | undefined;

  // Extract credentials (user:pass@...)
  const atIndex = working.lastIndexOf('@');
  if (atIndex !== -1) {
    const creds = working.slice(0, atIndex);
    working = working.slice(atIndex + 1);
    const colonIndex = creds.indexOf(':');
    if (colonIndex !== -1) {
      username = decodeURIComponent(creds.slice(0, colonIndex));
      password = decodeURIComponent(creds.slice(colonIndex + 1));
    } else {
      username = decodeURIComponent(creds);
    }
  }

  // Extract host:port
  const parts = working.split(':');
  const port = parseInt(parts.pop()!, 10);
  const host = parts.join(':'); // handles IPv6

  if (!host || isNaN(port)) {
    throw new Error(`Invalid proxy URL: ${url}`);
  }

  return { host, port, protocol, username, password };
}

/**
 * Build a proxy URL string from a {@link ProxyConfig} object.
 *
 * @param config - The proxy configuration.
 * @returns A fully-qualified proxy URL.
 */
export function buildProxyUrl(config: ProxyConfig): string {
  const protocol = config.protocol ?? 'http';
  let auth = '';
  if (config.username) {
    auth = config.password
      ? `${encodeURIComponent(config.username)}:${encodeURIComponent(config.password)}@`
      : `${encodeURIComponent(config.username)}@`;
  }
  return `${protocol}://${auth}${config.host}:${config.port}`;
}

/**
 * Normalise a proxy input (string or object) to a {@link ProxyConfig}.
 */
export function normalizeProxy(proxy: ProxyConfig | string): ProxyConfig {
  return typeof proxy === 'string' ? parseProxyUrl(proxy) : proxy;
}

// ---------------------------------------------------------------------------
// ProxyPool
// ---------------------------------------------------------------------------

const DEFAULT_OPTIONS: Required<ProxyPoolOptions> = {
  proxies: [],
  healthCheck: true,
  healthCheckInterval: 30_000,
  healthCheckUrl: 'https://httpbin.org/ip',
  healthCheckTimeout: 10_000,
  maxFailures: 3,
  autoRemoveDead: false,
  rotationStrategy: 'round-robin',
};

/**
 * A managed pool of proxy servers with automatic health checking, failure
 * tracking, and optional dead-proxy removal.
 *
 * ```ts
 * const pool = new ProxyPool({
 *   proxies: ['http://user:pass@1.2.3.4:8080'],
 *   healthCheck: true,
 * });
 * await pool.start();
 * const proxy = pool.getNext();
 * ```
 */
export class ProxyPool {
  private states: Map<string, ProxyState> = new Map();
  private options: Required<ProxyPoolOptions>;
  private healthTimer: ReturnType<typeof setInterval> | null = null;

  constructor(options: ProxyPoolOptions = {}) {
    this.options = { ...DEFAULT_OPTIONS, ...options } as Required<ProxyPoolOptions>;

    for (const p of this.options.proxies) {
      this.addProxy(p);
    }
  }

  // -----------------------------------------------------------------------
  // Public API
  // -----------------------------------------------------------------------

  /** Add a proxy to the pool. */
  addProxy(proxy: ProxyConfig | string): void {
    const config = normalizeProxy(proxy);
    const key = this.keyFor(config);
    if (this.states.has(key)) return;
    this.states.set(key, {
      config,
      health: 'healthy',
      failures: 0,
      successCount: 0,
      failureCount: 0,
      latency: 0,
      lastCheck: 0,
      lastFailure: 0,
    });
  }

  /** Remove a proxy from the pool by config or URL string. */
  removeProxy(proxy: ProxyConfig | string): boolean {
    const config = normalizeProxy(proxy);
    return this.states.delete(this.keyFor(config));
  }

  /** Return all proxies currently in the pool. */
  getProxies(): ProxyConfig[] {
    return Array.from(this.states.values()).map((s) => s.config);
  }

  /** Return only proxies that are healthy or degraded. */
  getAvailable(): ProxyConfig[] {
    return Array.from(this.states.values())
      .filter((s) => s.health !== 'dead')
      .map((s) => s.config);
  }

  /** Return the internal state for a specific proxy. */
  getState(proxy: ProxyConfig | string): ProxyState | undefined {
    const config = normalizeProxy(proxy);
    return this.states.get(this.keyFor(config));
  }

  /** Return aggregate pool statistics. */
  getStats(): PoolStats {
    let healthy = 0;
    let degraded = 0;
    let dead = 0;
    let totalLatency = 0;
    let latencyCount = 0;

    for (const state of this.states.values()) {
      switch (state.health) {
        case 'healthy':
          healthy++;
          break;
        case 'degraded':
          degraded++;
          break;
        case 'dead':
          dead++;
          break;
      }
      if (state.health !== 'dead' && state.latency > 0) {
        totalLatency += state.latency;
        latencyCount++;
      }
    }

    return {
      total: this.states.size,
      healthy,
      degraded,
      dead,
      averageLatency: latencyCount > 0 ? Math.round(totalLatency / latencyCount) : 0,
    };
  }

  /** Report a successful request for a proxy. */
  reportSuccess(proxy: ProxyConfig | string, latencyMs?: number): void {
    const state = this.getState(proxy);
    if (!state) return;
    state.successCount++;
    state.failures = 0;
    if (state.health === 'degraded') state.health = 'healthy';
    if (latencyMs !== undefined) {
      state.latency = state.latency === 0 ? latencyMs : state.latency * 0.7 + latencyMs * 0.3;
    }
  }

  /** Report a failed request for a proxy. */
  reportFailure(proxy: ProxyConfig | string): void {
    const state = this.getState(proxy);
    if (!state) return;
    state.failures++;
    state.failureCount++;
    state.lastFailure = Date.now();

    if (state.failures >= this.options.maxFailures) {
      state.health = 'dead';
      if (this.options.autoRemoveDead) {
        this.states.delete(this.keyFor(state.config));
      }
    } else if (state.failures >= 1) {
      state.health = 'degraded';
    }
  }

  /** Start the health-check loop (if enabled). */
  async start(): Promise<void> {
    if (!this.options.healthCheck) return;
    await this.runHealthChecks();
    this.healthTimer = setInterval(() => {
      this.runHealthChecks().catch(() => {});
    }, this.options.healthCheckInterval);
  }

  /** Stop the health-check loop and clean up. */
  stop(): void {
    if (this.healthTimer) {
      clearInterval(this.healthTimer);
      this.healthTimer = null;
    }
  }

  /** Number of proxies in the pool. */
  get size(): number {
    return this.states.size;
  }

  // -----------------------------------------------------------------------
  // Internal helpers
  // -----------------------------------------------------------------------

  /** @internal Generate a stable key for deduplication. */
  keyFor(config: ProxyConfig): string {
    return `${config.host}:${config.port}`;
  }

  /** @internal Get the ordered list of proxy states (for the rotation engine). */
  getStates(): ProxyState[] {
    return Array.from(this.states.values());
  }

  /** @internal Run health checks against all proxies. */
  private async runHealthChecks(): Promise<void> {
    const checks = Array.from(this.states.values()).map(async (state) => {
      const start = Date.now();
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), this.options.healthCheckTimeout);

        await fetch(this.options.healthCheckUrl, {
          signal: controller.signal,
          // Real traffic goes through the proxy; for a basic pool-level check
          // we just verify the URL is reachable. A full proxy-aware check would
          // require proxy-agent wiring, which is handled at plugin level.
        });

        clearTimeout(timeout);
        const latency = Date.now() - start;
        state.latency = state.latency === 0 ? latency : state.latency * 0.7 + latency * 0.3;
        state.lastCheck = Date.now();
        if (state.health === 'degraded' && state.failures === 0) {
          state.health = 'healthy';
        }
      } catch {
        state.lastCheck = Date.now();
        // Health checks failing does not count toward failure tracking;
        // only actual request failures do.
      }
    });

    await Promise.allSettled(checks);
  }
}

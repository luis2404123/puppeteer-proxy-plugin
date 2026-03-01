/**
 * Core type definitions for puppeteer-proxy-plugin.
 *
 * @module types
 */

/** Supported proxy protocol types. */
export type ProxyProtocol = 'http' | 'https' | 'socks4' | 'socks5';

/** Strategy used by the rotation engine to select proxies. */
export type RotationStrategy = 'round-robin' | 'random' | 'sticky';

/** Current health status of a proxy. */
export type ProxyHealth = 'healthy' | 'degraded' | 'dead';

/**
 * Configuration for a single proxy server.
 */
export interface ProxyConfig {
  /** Proxy host (IP or hostname). */
  host: string;
  /** Proxy port number. */
  port: number;
  /** Protocol to use. Defaults to `'http'`. */
  protocol?: ProxyProtocol;
  /** Username for proxy authentication. */
  username?: string;
  /** Password for proxy authentication. */
  password?: string;
  /** Optional human-readable label. */
  label?: string;
  /** Country code associated with the proxy (e.g. `'US'`). */
  country?: string;
}

/**
 * Options for initialising a {@link ProxyPool}.
 */
export interface ProxyPoolOptions {
  /** Initial list of proxies to populate the pool. */
  proxies?: (ProxyConfig | string)[];
  /** Enable automatic health checking. Defaults to `true`. */
  healthCheck?: boolean;
  /** Interval in milliseconds between health checks. Defaults to `30000`. */
  healthCheckInterval?: number;
  /** URL to use for health-check requests. Defaults to `'https://httpbin.org/ip'`. */
  healthCheckUrl?: string;
  /** Timeout in milliseconds for each health-check request. Defaults to `10000`. */
  healthCheckTimeout?: number;
  /** Number of consecutive failures before a proxy is marked dead. Defaults to `3`. */
  maxFailures?: number;
  /** Automatically remove dead proxies from the pool. Defaults to `false`. */
  autoRemoveDead?: boolean;
  /** Rotation strategy. Defaults to `'round-robin'`. */
  rotationStrategy?: RotationStrategy;
}

/**
 * Internal runtime state for a proxy inside the pool.
 */
export interface ProxyState {
  /** The underlying proxy configuration. */
  config: ProxyConfig;
  /** Current health status. */
  health: ProxyHealth;
  /** Number of consecutive failures. */
  failures: number;
  /** Total number of successful requests routed through this proxy. */
  successCount: number;
  /** Total number of failed requests routed through this proxy. */
  failureCount: number;
  /** Average latency in milliseconds (exponential moving average). */
  latency: number;
  /** Timestamp of the last successful health check. */
  lastCheck: number;
  /** Timestamp of the last recorded failure. */
  lastFailure: number;
}

/**
 * Aggregate statistics for the proxy pool.
 */
export interface PoolStats {
  /** Total number of proxies in the pool. */
  total: number;
  /** Number of healthy proxies. */
  healthy: number;
  /** Number of degraded proxies. */
  degraded: number;
  /** Number of dead proxies. */
  dead: number;
  /** Average latency across all healthy proxies in milliseconds. */
  averageLatency: number;
}

/**
 * Options for configuring a proxy on a per-page / per-context basis.
 */
export interface PageOptions {
  /** Use a specific proxy instead of letting the rotation engine decide. */
  proxy?: ProxyConfig | string;
  /** Sticky key for domain-based sticky sessions (used with `'sticky'` strategy). */
  stickyKey?: string;
  /** Request timeout in milliseconds for pages opened with this proxy. */
  timeout?: number;
}

/**
 * Options for the Puppeteer plugin.
 */
export interface PuppeteerPluginOptions extends ProxyPoolOptions {
  /**
   * When `true`, each call to `getPage` creates a new incognito context
   * so that cookies / cache are isolated per-proxy. Defaults to `true`.
   */
  incognito?: boolean;
}

/**
 * Options for the Playwright plugin.
 */
export interface PlaywrightPluginOptions extends ProxyPoolOptions {
  /**
   * When `true`, each call to `getContext` creates a fresh browser context.
   * Defaults to `true`.
   */
  freshContext?: boolean;
}

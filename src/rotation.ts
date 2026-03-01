/**
 * Rotation engine with pluggable strategies.
 *
 * @module rotation
 */

import type { ProxyConfig, ProxyState, RotationStrategy } from './types';
import type { ProxyPool } from './proxy-pool';

/**
 * Selects the next proxy from the pool according to the active
 * {@link RotationStrategy}.
 *
 * Strategies:
 *
 * | Strategy       | Description |
 * |----------------|-------------|
 * | `round-robin`  | Cycle through available proxies in order. |
 * | `random`       | Pick a random available proxy on each call. |
 * | `sticky`       | Pin a specific key (e.g. a domain) to a proxy for the session lifetime. |
 */
export class RotationEngine {
  private pool: ProxyPool;
  private strategy: RotationStrategy;
  private index = 0;
  private stickyMap: Map<string, string> = new Map();

  constructor(pool: ProxyPool, strategy: RotationStrategy = 'round-robin') {
    this.pool = pool;
    this.strategy = strategy;
  }

  // -----------------------------------------------------------------------
  // Public API
  // -----------------------------------------------------------------------

  /** Get the current rotation strategy. */
  getStrategy(): RotationStrategy {
    return this.strategy;
  }

  /** Change the rotation strategy at runtime. */
  setStrategy(strategy: RotationStrategy): void {
    this.strategy = strategy;
  }

  /**
   * Return the next proxy according to the active strategy.
   *
   * @param stickyKey - Optional key used for `sticky` strategy (e.g. domain name).
   * @returns A {@link ProxyConfig}, or `null` if no available proxies exist.
   */
  getNext(stickyKey?: string): ProxyConfig | null {
    const available = this.getAvailableStates();
    if (available.length === 0) return null;

    switch (this.strategy) {
      case 'round-robin':
        return this.roundRobin(available);
      case 'random':
        return this.random(available);
      case 'sticky':
        return this.sticky(available, stickyKey);
      default:
        return this.roundRobin(available);
    }
  }

  /** Clear all sticky session mappings. */
  clearSticky(): void {
    this.stickyMap.clear();
  }

  /** Remove the sticky mapping for a specific key. */
  removeStickyKey(key: string): boolean {
    return this.stickyMap.delete(key);
  }

  /** Return the number of active sticky mappings. */
  get stickySize(): number {
    return this.stickyMap.size;
  }

  // -----------------------------------------------------------------------
  // Strategies
  // -----------------------------------------------------------------------

  private roundRobin(available: ProxyState[]): ProxyConfig {
    this.index = this.index % available.length;
    const state = available[this.index];
    this.index = (this.index + 1) % available.length;
    return state.config;
  }

  private random(available: ProxyState[]): ProxyConfig {
    const idx = Math.floor(Math.random() * available.length);
    return available[idx].config;
  }

  private sticky(available: ProxyState[], key?: string): ProxyConfig {
    if (!key) return this.roundRobin(available);

    const existingKey = this.stickyMap.get(key);
    if (existingKey) {
      const existing = available.find(
        (s) => `${s.config.host}:${s.config.port}` === existingKey,
      );
      if (existing) return existing.config;
      // Previously assigned proxy is no longer available; reassign.
      this.stickyMap.delete(key);
    }

    const selected = this.roundRobin(available);
    this.stickyMap.set(key, `${selected.host}:${selected.port}`);
    return selected;
  }

  // -----------------------------------------------------------------------
  // Helpers
  // -----------------------------------------------------------------------

  /** Return proxy states that are not marked as dead. */
  private getAvailableStates(): ProxyState[] {
    return this.pool.getStates().filter((s) => s.health !== 'dead');
  }
}

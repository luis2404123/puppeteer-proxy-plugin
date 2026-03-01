/**
 * puppeteer-proxy-plugin
 *
 * Seamless proxy integration for Puppeteer and Playwright with automatic
 * rotation, health checking, and per-page proxy assignment.
 *
 * @packageDocumentation
 */

// Types
export type {
  ProxyConfig,
  ProxyPoolOptions,
  ProxyState,
  ProxyHealth,
  PoolStats,
  ProxyProtocol,
  RotationStrategy,
  PageOptions,
  PuppeteerPluginOptions,
  PlaywrightPluginOptions,
} from './types';

// Proxy pool & utilities
export { ProxyPool, parseProxyUrl, buildProxyUrl, normalizeProxy } from './proxy-pool';

// Rotation engine
export { RotationEngine } from './rotation';

// Framework plugins
export { PuppeteerProxyPlugin } from './puppeteer-plugin';
export { PlaywrightProxyPlugin } from './playwright-plugin';

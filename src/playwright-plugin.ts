/**
 * Playwright integration using native per-context proxy support.
 *
 * @module playwright-plugin
 */

import type { ProxyConfig, PlaywrightPluginOptions, PageOptions } from './types';
import { ProxyPool, buildProxyUrl, normalizeProxy } from './proxy-pool';
import { RotationEngine } from './rotation';

/**
 * Seamless proxy integration for Playwright.
 *
 * Playwright natively supports per-context proxy configuration, so this
 * plugin does not require any third-party relay. Each browser context is
 * launched with its own proxy, providing complete cookie/cache isolation.
 *
 * ```ts
 * import { chromium } from 'playwright';
 * import { PlaywrightProxyPlugin } from 'puppeteer-proxy-plugin';
 *
 * const plugin = new PlaywrightProxyPlugin({
 *   proxies: ['http://user:pass@proxy1.example.com:8080'],
 * });
 *
 * const browser = await plugin.launch(chromium);
 * const { context, page } = await plugin.getContext(browser);
 * await page.goto('https://example.com');
 * await plugin.close(browser);
 * ```
 */
export class PlaywrightProxyPlugin {
  private pool: ProxyPool;
  private rotation: RotationEngine;
  private options: PlaywrightPluginOptions;

  constructor(options: PlaywrightPluginOptions = {}) {
    this.options = { freshContext: true, ...options };
    this.pool = new ProxyPool(options);
    this.rotation = new RotationEngine(this.pool, options.rotationStrategy ?? 'round-robin');
  }

  // -----------------------------------------------------------------------
  // Public API
  // -----------------------------------------------------------------------

  /** Access the underlying proxy pool. */
  getPool(): ProxyPool {
    return this.pool;
  }

  /** Access the rotation engine. */
  getRotation(): RotationEngine {
    return this.rotation;
  }

  /**
   * Launch a Playwright browser.
   *
   * Unlike Puppeteer, the proxy is not set at launch time -- it is
   * configured per-context in {@link getContext}.
   *
   * @param browserType - A Playwright browser type (e.g. `chromium`).
   * @param launchOptions - Additional launch options.
   */
  async launch(browserType: any, launchOptions: Record<string, any> = {}): Promise<any> {
    await this.pool.start();
    return browserType.launch(launchOptions);
  }

  /**
   * Create a new browser context and page with proxy configuration.
   *
   * @param browser - A Playwright `Browser` instance.
   * @param pageOptions - Per-context proxy options.
   * @returns An object containing the `context` and the first `page`.
   */
  async getContext(
    browser: any,
    pageOptions: PageOptions = {},
  ): Promise<{ context: any; page: any }> {
    const proxy = pageOptions.proxy
      ? normalizeProxy(pageOptions.proxy)
      : this.rotation.getNext(pageOptions.stickyKey) ?? undefined;

    const contextOptions: Record<string, any> = {};

    if (proxy) {
      contextOptions.proxy = this.buildPlaywrightProxy(proxy);
    }

    const context = await browser.newContext(contextOptions);
    const page = await context.newPage();

    if (pageOptions.timeout) {
      context.setDefaultNavigationTimeout(pageOptions.timeout);
    }

    return { context, page };
  }

  /**
   * Create a page in a new context with a specific proxy.
   *
   * Convenience wrapper around {@link getContext} that returns only the page.
   */
  async getPage(browser: any, pageOptions: PageOptions = {}): Promise<any> {
    const { page } = await this.getContext(browser, pageOptions);
    return page;
  }

  /**
   * Close the browser and stop health checking.
   */
  async close(browser: any): Promise<void> {
    this.pool.stop();
    if (browser) {
      await browser.close();
    }
  }

  // -----------------------------------------------------------------------
  // Internal
  // -----------------------------------------------------------------------

  /**
   * Build a Playwright-compatible proxy configuration object.
   */
  private buildPlaywrightProxy(proxy: ProxyConfig): Record<string, string> {
    const result: Record<string, string> = {
      server: `${proxy.protocol ?? 'http'}://${proxy.host}:${proxy.port}`,
    };

    if (proxy.username) result.username = proxy.username;
    if (proxy.password) result.password = proxy.password;

    return result;
  }
}

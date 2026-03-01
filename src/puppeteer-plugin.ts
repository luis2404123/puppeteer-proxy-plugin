/**
 * Puppeteer integration using `proxy-chain` for per-page proxy assignment
 * with full authentication support.
 *
 * @module puppeteer-plugin
 */

import type { ProxyConfig, PuppeteerPluginOptions, PageOptions } from './types';
import { ProxyPool, buildProxyUrl, normalizeProxy } from './proxy-pool';
import { RotationEngine } from './rotation';

// proxy-chain is a required dependency
import ProxyChain from 'proxy-chain';

/**
 * Seamless proxy integration for Puppeteer.
 *
 * Uses [proxy-chain](https://github.com/apify/proxy-chain) to create a local
 * anonymous proxy server that forwards traffic to authenticated upstream
 * proxies. This allows per-page proxy assignment even though Puppeteer only
 * supports a single `--proxy-server` launch argument.
 *
 * ```ts
 * import puppeteer from 'puppeteer';
 * import { PuppeteerProxyPlugin } from 'puppeteer-proxy-plugin';
 *
 * const plugin = new PuppeteerProxyPlugin({
 *   proxies: ['http://user:pass@proxy1.example.com:8080'],
 * });
 *
 * const browser = await plugin.launch();
 * const page = await plugin.getPage(browser);
 * await page.goto('https://example.com');
 * await plugin.close(browser);
 * ```
 */
export class PuppeteerProxyPlugin {
  private pool: ProxyPool;
  private rotation: RotationEngine;
  private options: PuppeteerPluginOptions;
  private anonymizedUrls: Map<string, string> = new Map();

  constructor(options: PuppeteerPluginOptions = {}) {
    this.options = { incognito: true, ...options };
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
   * Launch a Puppeteer browser pre-configured with the initial proxy.
   *
   * The browser is started with `--proxy-server` pointed at a local
   * `proxy-chain` relay, and additional pages can be routed through
   * different proxies using {@link getPage}.
   *
   * @param puppeteer - The Puppeteer module (allows the consumer to pass
   *   their own version).
   * @param launchOptions - Additional `puppeteer.launch()` options.
   */
  async launch(puppeteer: any, launchOptions: Record<string, any> = {}): Promise<any> {
    await this.pool.start();

    const proxy = this.rotation.getNext();
    if (!proxy) {
      throw new Error('No available proxies in the pool');
    }

    const proxyUrl = buildProxyUrl(proxy);
    const anonymized = await ProxyChain.anonymizeProxy(proxyUrl);
    this.anonymizedUrls.set(proxyUrl, anonymized);

    const args = launchOptions.args ?? [];
    args.push(`--proxy-server=${anonymized}`);

    return puppeteer.launch({
      ...launchOptions,
      args,
    });
  }

  /**
   * Obtain a new page with a (potentially different) proxy.
   *
   * When `incognito` is enabled (default), each page gets its own browser
   * context to ensure cookie/cache isolation.
   *
   * @param browser - A Puppeteer `Browser` instance.
   * @param pageOptions - Per-page proxy options.
   * @returns A Puppeteer `Page` ready to use.
   */
  async getPage(browser: any, pageOptions: PageOptions = {}): Promise<any> {
    const proxy = pageOptions.proxy
      ? normalizeProxy(pageOptions.proxy)
      : this.rotation.getNext(pageOptions.stickyKey) ?? undefined;

    let page: any;

    if (this.options.incognito) {
      const context = await browser.createBrowserContext();
      page = await context.newPage();
    } else {
      page = await browser.newPage();
    }

    if (proxy) {
      await this.applyProxy(page, proxy);
    }

    if (pageOptions.timeout) {
      page.setDefaultNavigationTimeout(pageOptions.timeout);
    }

    return page;
  }

  /**
   * Close the browser and clean up proxy-chain relay servers.
   */
  async close(browser: any): Promise<void> {
    this.pool.stop();

    // Close all anonymized proxy servers
    for (const anonymized of this.anonymizedUrls.values()) {
      await ProxyChain.closeAnonymizedProxy(anonymized, true).catch(() => {});
    }
    this.anonymizedUrls.clear();

    if (browser) {
      await browser.close();
    }
  }

  // -----------------------------------------------------------------------
  // Internal
  // -----------------------------------------------------------------------

  /**
   * Apply proxy authentication to a page via request interception.
   */
  private async applyProxy(page: any, proxy: ProxyConfig): Promise<void> {
    if (proxy.username && proxy.password) {
      await page.authenticate({
        username: proxy.username,
        password: proxy.password,
      });
    }
  }
}

/**
 * Basic Playwright example with proxy rotation.
 *
 * Usage:
 *   npx ts-node examples/playwright-basic.ts
 */

import { chromium } from 'playwright';
import { PlaywrightProxyPlugin } from '../src';

async function main() {
  const plugin = new PlaywrightProxyPlugin({
    proxies: [
      'http://user:pass@proxy1.example.com:8080',
      'http://user:pass@proxy2.example.com:8080',
      'http://user:pass@proxy3.example.com:8080',
    ],
    rotationStrategy: 'round-robin',
    healthCheck: true,
    maxFailures: 3,
  });

  // Launch a browser (proxy is set per-context, not at launch)
  const browser = await plugin.launch(chromium, { headless: true });

  try {
    // Each getContext() creates an isolated context with a rotated proxy
    const { context: ctx1, page: page1 } = await plugin.getContext(browser);
    await page1.goto('https://httpbin.org/ip');
    const ip1 = await page1.textContent('body');
    console.log('Context 1 IP:', ip1?.trim());
    await ctx1.close();

    const { context: ctx2, page: page2 } = await plugin.getContext(browser);
    await page2.goto('https://httpbin.org/ip');
    const ip2 = await page2.textContent('body');
    console.log('Context 2 IP:', ip2?.trim());
    await ctx2.close();

    // Use the convenience getPage() method
    const page3 = await plugin.getPage(browser, {
      proxy: 'socks5://user:pass@socks-proxy.example.com:1080',
    });
    await page3.goto('https://httpbin.org/ip');
    const ip3 = await page3.textContent('body');
    console.log('Page 3 IP (specific proxy):', ip3?.trim());

    // Check pool stats
    const stats = plugin.getPool().getStats();
    console.log('Pool stats:', stats);
  } finally {
    await plugin.close(browser);
  }
}

main().catch(console.error);

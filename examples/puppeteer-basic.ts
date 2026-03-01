/**
 * Basic Puppeteer example with proxy rotation.
 *
 * Usage:
 *   npx ts-node examples/puppeteer-basic.ts
 */

import puppeteer from 'puppeteer';
import { PuppeteerProxyPlugin } from '../src';

async function main() {
  const plugin = new PuppeteerProxyPlugin({
    proxies: [
      'http://user:pass@proxy1.example.com:8080',
      'http://user:pass@proxy2.example.com:8080',
      'http://user:pass@proxy3.example.com:8080',
    ],
    rotationStrategy: 'round-robin',
    healthCheck: true,
    healthCheckInterval: 30_000,
    maxFailures: 3,
  });

  // Launch a browser with the first proxy
  const browser = await plugin.launch(puppeteer, { headless: true });

  try {
    // Each getPage() rotates to the next proxy
    const page1 = await plugin.getPage(browser);
    await page1.goto('https://httpbin.org/ip');
    const ip1 = await page1.evaluate(() => document.body.textContent);
    console.log('Page 1 IP:', ip1?.trim());

    const page2 = await plugin.getPage(browser);
    await page2.goto('https://httpbin.org/ip');
    const ip2 = await page2.evaluate(() => document.body.textContent);
    console.log('Page 2 IP:', ip2?.trim());

    // Use a specific proxy for a page
    const page3 = await plugin.getPage(browser, {
      proxy: 'socks5://user:pass@socks-proxy.example.com:1080',
    });
    await page3.goto('https://httpbin.org/ip');
    const ip3 = await page3.evaluate(() => document.body.textContent);
    console.log('Page 3 IP (specific proxy):', ip3?.trim());

    // Check pool stats
    const stats = plugin.getPool().getStats();
    console.log('Pool stats:', stats);
  } finally {
    await plugin.close(browser);
  }
}

main().catch(console.error);

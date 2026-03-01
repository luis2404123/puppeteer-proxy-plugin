/**
 * Rotation strategy examples.
 *
 * Demonstrates round-robin, random, and sticky (per-domain) strategies
 * using the ProxyPool and RotationEngine directly.
 *
 * Usage:
 *   npx ts-node examples/rotation.ts
 */

import { ProxyPool, RotationEngine } from '../src';

function main() {
  const pool = new ProxyPool({
    proxies: [
      'http://user:pass@us-proxy.example.com:8080',
      'http://user:pass@eu-proxy.example.com:8080',
      'http://user:pass@ap-proxy.example.com:8080',
    ],
  });

  // -------------------------------------------------------------------------
  // 1. Round-Robin
  // -------------------------------------------------------------------------
  console.log('=== Round-Robin Strategy ===\n');

  const roundRobin = new RotationEngine(pool, 'round-robin');

  for (let i = 0; i < 6; i++) {
    const proxy = roundRobin.getNext();
    console.log(`  Request ${i + 1}: ${proxy?.host}:${proxy?.port}`);
  }

  // -------------------------------------------------------------------------
  // 2. Random
  // -------------------------------------------------------------------------
  console.log('\n=== Random Strategy ===\n');

  const random = new RotationEngine(pool, 'random');

  for (let i = 0; i < 6; i++) {
    const proxy = random.getNext();
    console.log(`  Request ${i + 1}: ${proxy?.host}:${proxy?.port}`);
  }

  // -------------------------------------------------------------------------
  // 3. Sticky (per-domain)
  // -------------------------------------------------------------------------
  console.log('\n=== Sticky Strategy (per-domain) ===\n');

  const sticky = new RotationEngine(pool, 'sticky');

  const domains = ['google.com', 'github.com', 'google.com', 'github.com', 'example.com'];

  for (const domain of domains) {
    const proxy = sticky.getNext(domain);
    console.log(`  ${domain} -> ${proxy?.host}:${proxy?.port}`);
  }

  console.log(`\n  Active sticky mappings: ${sticky.stickySize}`);

  // -------------------------------------------------------------------------
  // 4. Switching strategies at runtime
  // -------------------------------------------------------------------------
  console.log('\n=== Runtime Strategy Switch ===\n');

  const engine = new RotationEngine(pool, 'round-robin');
  console.log(`  Current strategy: ${engine.getStrategy()}`);

  engine.setStrategy('random');
  console.log(`  Switched to: ${engine.getStrategy()}`);

  engine.setStrategy('sticky');
  console.log(`  Switched to: ${engine.getStrategy()}`);

  // -------------------------------------------------------------------------
  // 5. Failure tracking and pool stats
  // -------------------------------------------------------------------------
  console.log('\n=== Failure Tracking ===\n');

  const proxies = pool.getProxies();

  // Simulate some failures
  pool.reportFailure(proxies[0]);
  pool.reportFailure(proxies[0]);
  console.log(`  ${proxies[0].host} status: ${pool.getState(proxies[0])?.health}`);
  console.log(`  ${proxies[0].host} failures: ${pool.getState(proxies[0])?.failures}`);

  // Report a success to recover
  pool.reportSuccess(proxies[0], 150);
  console.log(`  After success: ${pool.getState(proxies[0])?.health}`);

  // Pool stats
  const stats = pool.getStats();
  console.log('\n  Pool stats:', JSON.stringify(stats, null, 2));
}

main();

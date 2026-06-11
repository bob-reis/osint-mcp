/**
 * OpenPhish — Phishing URL feed
 * Free community feed, no key required.
 * Real-time phishing URLs detected by OpenPhish's automated detection pipeline.
 */

export const name = 'openphish';
export const description = 'OpenPhish — real-time phishing URL feed. Returns active phishing URLs targeting major brands (banks, PayPal, Microsoft, crypto). Free community feed, no key.';

export async function run(_ctx, params) {
  const query = (params.query || '').trim().toLowerCase();
  const limit = Math.min(Number(params.limit || 50), 500);

  const resp = await fetch('https://openphish.com/feed.txt', {
    headers: { 'User-Agent': 'osint-mcp/1.0' },
    signal: AbortSignal.timeout(20000),
  });
  if (!resp.ok) throw new Error(`OpenPhish HTTP ${resp.status}`);
  const text = await resp.text();

  let urls = text.trim().split('\n').map((u) => u.trim()).filter(Boolean);

  if (query) {
    urls = urls.filter((u) => u.toLowerCase().includes(query));
  }

  // Extract domain and basic info from each URL
  const parsed = urls.slice(0, limit).map((url) => {
    let domain = '';
    let scheme = '';
    try {
      const u = new URL(url);
      domain = u.hostname;
      scheme = u.protocol.replace(':', '');
    } catch {
      domain = url.split('/')[2] || url;
    }
    return { url, domain, scheme };
  });

  // Aggregate by domain to find repeat offenders
  const domainCounts = {};
  for (const { domain } of parsed) {
    domainCounts[domain] = (domainCounts[domain] || 0) + 1;
  }
  const topDomains = Object.entries(domainCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([domain, count]) => ({ domain, count }));

  return {
    query: query || 'all',
    total: urls.length,
    showing: parsed.length,
    urls: parsed,
    topDomains,
    source: 'OpenPhish Community Feed',
    note: 'Active phishing URLs. May change rapidly — use for blocklist/investigation, not caching.',
  };
}

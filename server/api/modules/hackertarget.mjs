/**
 * HackerTarget — DNS lookups and host discovery
 * Free tier: ~100 req/day without key.
 * Provides forward DNS, reverse DNS, host discovery, and network lookups.
 */

export const name = 'hackertarget';
export const description = 'HackerTarget DNS and host discovery — forward/reverse DNS, hosts on same IP, ASN lookup. Query with domain (example.com), IP (1.2.3.4), or ASN (AS15169). Free, no key required.';

export async function run(_ctx, params) {
  const query = (params.query || '').trim();
  if (!query) throw new Error('query required: domain (example.com), IP (1.2.3.4), or ASN (AS12345)');

  const isIP = /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(query);
  const isASN = /^AS\d+$/i.test(query);

  const fetchText = async (url) => {
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'osint-mcp/1.0' },
      signal: AbortSignal.timeout(15000),
    });
    if (!resp.ok) throw new Error(`HackerTarget HTTP ${resp.status}`);
    return resp.text();
  };

  const results = {};

  if (isIP) {
    // Reverse DNS lookup
    const [reverseDns, hostsOnIp] = await Promise.allSettled([
      fetchText(`https://api.hackertarget.com/reversedns/?q=${encodeURIComponent(query)}`),
      fetchText(`https://api.hackertarget.com/reverseiplookup/?q=${encodeURIComponent(query)}`),
    ]);

    const parseLines = (r) => r.status === 'fulfilled'
      ? r.value.trim().split('\n').filter((l) => l && !l.includes('error'))
      : [];

    results.reverseDns = parseLines(reverseDns);
    results.hostsOnSameIp = parseLines(hostsOnIp);
    results.type = 'ip_lookup';
  } else if (isASN) {
    const asnData = await fetchText(`https://api.hackertarget.com/aslookup/?q=${encodeURIComponent(query)}`);
    const lines = asnData.trim().split('\n').filter(Boolean);
    results.asn = query.toUpperCase();
    results.prefixes = lines.map((l) => l.trim()).filter((l) => l && !l.includes('error'));
    results.type = 'asn_lookup';
  } else {
    // Domain — run DNS + host discovery in parallel
    const [dnsLookup, hostsearch, geoLookup] = await Promise.allSettled([
      fetchText(`https://api.hackertarget.com/dnslookup/?q=${encodeURIComponent(query)}`),
      fetchText(`https://api.hackertarget.com/hostsearch/?q=${encodeURIComponent(query)}`),
      fetchText(`https://api.hackertarget.com/geoip/?q=${encodeURIComponent(query)}`),
    ]);

    const parseLines = (r) => r.status === 'fulfilled'
      ? r.value.trim().split('\n').filter((l) => l && !l.includes('error'))
      : [];

    const dnsLines = parseLines(dnsLookup);
    const dnsRecords = dnsLines.map((line) => {
      const parts = line.split(',').map((p) => p.trim());
      return parts.length >= 2
        ? { host: parts[0], value: parts[1], type: parts[2] || 'A' }
        : { raw: line };
    });

    const subdomains = parseLines(hostsearch).map((line) => {
      const parts = line.split(',').map((p) => p.trim());
      return { subdomain: parts[0] || line, ip: parts[1] || '' };
    });

    const geoLines = parseLines(geoLookup);
    const geo = {};
    for (const line of geoLines) {
      const [k, v] = line.split(':').map((s) => s.trim());
      if (k && v) geo[k.toLowerCase().replace(/\s+/g, '_')] = v;
    }

    results.domain = query;
    results.dnsRecords = dnsRecords;
    results.subdomains = subdomains.slice(0, 200);
    results.geo = geo;
    results.type = 'domain_lookup';
  }

  return {
    query,
    ...results,
    source: 'HackerTarget.com (free tier — 100 req/day)',
  };
}

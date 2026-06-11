/**
 * urlscan.io — URL scan and phishing detection
 * Free search API, no key required for basic queries.
 * Requires an API key for submitting new scans.
 */

export const name = 'urlscan_search';
export const description = 'urlscan.io — search/analyze URLs for malware, phishing, and malicious infrastructure. Returns screenshot URLs, verdicts, DOM info, and detected technologies. Free, no key needed.';

export async function run(_ctx, params) {
  const query = (params.query || '').trim();
  if (!query) throw new Error('query required: domain, IP, URL fragment, hash, or ASN (e.g. "evil.com" or "AS12345")');
  const limit = Math.min(Number(params.limit || 20), 100);

  // Build search query — urlscan supports Lucene-style queries
  // Common patterns: domain:example.com, ip:1.2.3.4, asn:AS1234, page.url:phish
  const searchUrl = new URL('https://urlscan.io/api/v1/search/');
  searchUrl.searchParams.set('q', query);
  searchUrl.searchParams.set('size', String(limit));
  searchUrl.searchParams.set('sort', 'date:desc');

  const resp = await fetch(searchUrl.toString(), {
    headers: { Accept: 'application/json', 'User-Agent': 'osint-mcp/1.0' },
    signal: AbortSignal.timeout(20000),
  });
  if (!resp.ok) throw new Error(`urlscan.io HTTP ${resp.status}`);
  const data = await resp.json();
  const results = Array.isArray(data?.results) ? data.results : [];

  return {
    query,
    total: data.total || results.length,
    scans: results.map((r) => ({
      scanId: r._id || '',
      url: r.page?.url || '',
      domain: r.page?.domain || '',
      ip: r.page?.ip || '',
      asn: r.page?.asn || '',
      country: r.page?.country || '',
      server: r.page?.server || '',
      submittedAt: r.task?.time || '',
      screenshot: r.screenshot ? `https://urlscan.io/screenshots/${r._id}.png` : null,
      verdict: {
        score: r.verdicts?.overall?.score ?? null,
        malicious: r.verdicts?.overall?.malicious ?? false,
        categories: r.verdicts?.overall?.categories || [],
        brands: r.verdicts?.overall?.brands || [],
      },
      stats: {
        ipCount: r.stats?.ipStats?.length || 0,
        domainCount: r.stats?.domainStats?.length || 0,
        secureRequests: r.stats?.secureRequests || 0,
        tlsValidDays: r.stats?.tlsStats?.[0]?.count || null,
      },
      reportUrl: `https://urlscan.io/result/${r._id}/`,
    })),
    source: 'urlscan.io',
  };
}

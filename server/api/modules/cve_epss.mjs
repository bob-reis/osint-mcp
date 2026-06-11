/**
 * FIRST EPSS — Exploit Prediction Scoring System
 * Free API, no key required.
 * Provides daily-updated probability that a CVE will be exploited in the wild.
 * Scores range 0.0–1.0; percentile shows rank vs. all ~200K CVEs.
 */

export const name = 'cve_epss';
export const description = 'FIRST EPSS (Exploit Prediction Scoring System) — probability a CVE will be exploited in 30 days. Query by CVE ID(s), threshold, or top scored. Complements CVSS severity with exploitation likelihood. Free, no key.';

export async function run(_ctx, params) {
  const query = (params.query || '').trim();
  const limit = Math.min(Number(params.limit || 30), 100);
  const minScore = Number(params.min_score || 0);

  const url = new URL('https://api.first.org/data/v1/epss');

  if (query) {
    // Support comma-separated CVE IDs
    const cves = query.split(',').map((c) => c.trim()).filter(Boolean).join(',');
    url.searchParams.set('cve', cves);
  } else {
    // Get top EPSS scores (most likely to be exploited)
    url.searchParams.set('order', 'epss-');
    url.searchParams.set('limit', String(limit));
    if (minScore > 0) url.searchParams.set('epss-gt', String(minScore));
  }

  const resp = await fetch(url.toString(), {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(20000),
  });
  if (!resp.ok) throw new Error(`EPSS API HTTP ${resp.status}`);
  const data = await resp.json();

  const items = Array.isArray(data?.data) ? data.data : [];
  return {
    query: query || `top ${limit} by EPSS score`,
    total: data.total || items.length,
    date: data.epss_date || '',
    scores: items.map((item) => ({
      cveId: item.cve || '',
      epssScore: parseFloat(item.epss) || 0,
      percentile: parseFloat(item.percentile) || 0,
      date: item.date || '',
      exploitabilityLabel: parseFloat(item.epss) >= 0.9 ? 'CRITICAL'
        : parseFloat(item.epss) >= 0.5 ? 'HIGH'
        : parseFloat(item.epss) >= 0.1 ? 'MEDIUM'
        : 'LOW',
      nvdUrl: `https://nvd.nist.gov/vuln/detail/${item.cve}`,
    })),
    source: 'FIRST EPSS',
    note: 'EPSS score = probability of exploitation in next 30 days (0–1). Percentile = rank vs all ~200K CVEs.',
  };
}

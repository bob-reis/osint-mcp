/**
 * abuse.ch SSLBL — SSL Blacklist (botnet C2 certificate fingerprints)
 * Free, no key required.
 * Tracks SSL certificates used by botnet C2 servers.
 * Useful for detecting traffic to malware command-and-control infrastructure.
 */

export const name = 'sslbl';
export const description = 'abuse.ch SSLBL — SSL certificate blacklist for botnet C2 infrastructure. Returns SHA1 fingerprints, subjects, and malware families using those certs. Free, no key.';

export async function run(_ctx, params) {
  const query = (params.query || '').trim().toLowerCase();
  const limit = Math.min(Number(params.limit || 50), 500);

  const resp = await fetch('https://sslbl.abuse.ch/blacklist/sslblacklist.json', {
    headers: { Accept: 'application/json', 'User-Agent': 'osint-mcp/1.0' },
    signal: AbortSignal.timeout(20000),
  });
  if (!resp.ok) throw new Error(`SSLBL HTTP ${resp.status}`);
  const data = await resp.json();

  let certs = Array.isArray(data?.blacklist) ? data.blacklist : [];

  if (query) {
    certs = certs.filter((c) =>
      (c.sha1_fingerprint || '').toLowerCase().includes(query) ||
      (c.subject || '').toLowerCase().includes(query) ||
      (c.reason || '').toLowerCase().includes(query)
    );
  }

  return {
    query: query || 'all',
    total: data.blacklist?.length || 0,
    filtered: certs.length,
    certificates: certs.slice(0, limit).map((c) => ({
      sha1: c.sha1_fingerprint || '',
      listingDate: c.listing_date || '',
      listingReason: c.listing_reason || '',
      subject: c.subject || '',
    })),
    meta: {
      generated: data.generated_at || '',
      version: data.version || '',
    },
    source: 'abuse.ch SSLBL',
    note: 'Certificates used by botnet C2 servers. Block these to prevent malware C2 communication.',
  };
}

/**
 * OpenCorporates — Global Company Registry
 * Free tier: rate-limited (up to 500 req/day unauthenticated).
 * Covers companies in 140+ jurisdictions worldwide.
 * Set OPENCORPORATES_API_KEY for higher limits.
 */

export const name = 'opencorporates';
export const description = 'OpenCorporates — search 200M+ companies across 140 jurisdictions. Find registered companies, officers/directors, status, registered addresses. Useful for OSINT on shell companies, sanctions evasion, corporate structure. Free tier available.';

export async function run(_ctx, params) {
  const query = (params.query || '').trim();
  if (!query) throw new Error('query required: company name, registration number, or officer name');
  const limit = Math.min(Number(params.limit || 20), 100);
  const jurisdiction = (params.jurisdiction || '').toLowerCase(); // e.g. "us_de", "gb", "ru"
  const apiKey = process.env.OPENCORPORATES_API_KEY || '';

  const baseUrl = 'https://api.opencorporates.com/v0.4';
  const headers = { Accept: 'application/json', 'User-Agent': 'osint-mcp/1.0' };

  const buildUrl = (path, extraParams = {}) => {
    const url = new URL(`${baseUrl}${path}`);
    url.searchParams.set('q', query);
    url.searchParams.set('per_page', String(Math.min(limit, 30)));
    if (jurisdiction) url.searchParams.set('jurisdiction_code', jurisdiction);
    if (apiKey) url.searchParams.set('api_token', apiKey);
    Object.entries(extraParams).forEach(([k, v]) => url.searchParams.set(k, String(v)));
    return url.toString();
  };

  // Fetch companies + officers in parallel
  const [companiesResp, officersResp] = await Promise.allSettled([
    fetch(buildUrl('/companies/search'), { headers, signal: AbortSignal.timeout(20000) }),
    fetch(buildUrl('/officers/search'), { headers, signal: AbortSignal.timeout(20000) }),
  ]);

  const results = {};

  if (companiesResp.status === 'fulfilled' && companiesResp.value.ok) {
    const data = await companiesResp.value.json();
    const companies = data?.results?.companies || [];
    results.companies = companies.slice(0, limit).map((c) => {
      const co = c.company || c;
      return {
        name: co.name || '',
        jurisdiction: co.jurisdiction_code || '',
        companyNumber: co.company_number || '',
        companyType: co.company_type || '',
        status: co.current_status || '',
        incorporatedOn: co.incorporation_date || '',
        dissolutionDate: co.dissolution_date || '',
        address: co.registered_address?.in_full || co.registered_address?.street_address || '',
        opencorporatesUrl: co.opencorporates_url || `https://opencorporates.com/companies/${co.jurisdiction_code}/${co.company_number}`,
        source: co.source?.publisher || '',
        inactive: co.inactive || false,
        branchStatus: co.branch || '',
      };
    });
    results.totalCompanies = data?.results?.total_count || companies.length;
  }

  if (officersResp.status === 'fulfilled' && officersResp.value.ok) {
    const data = await officersResp.value.json();
    const officers = data?.results?.officers || [];
    results.officers = officers.slice(0, 10).map((o) => {
      const off = o.officer || o;
      return {
        name: off.name || '',
        position: off.position || '',
        startDate: off.start_date || '',
        endDate: off.end_date || '',
        inactive: off.inactive || false,
        nationality: off.nationality || '',
        companyName: off.company?.name || '',
        companyJurisdiction: off.company?.jurisdiction_code || '',
        companyNumber: off.company?.company_number || '',
        opencorporatesUrl: off.opencorporates_url || '',
      };
    });
    results.totalOfficers = data?.results?.total_count || officers.length;
  }

  return {
    query,
    jurisdiction: jurisdiction || 'all',
    results,
    source: 'OpenCorporates (opencorporates.com)',
    note: apiKey ? 'Using API key for higher rate limits.' : 'Free tier (rate-limited). Set OPENCORPORATES_API_KEY for more requests.',
  };
}

/**
 * Food Security Intelligence
 * Sources: WFP HungerMap Live API, FEWS NET RSS, ReliefWeb food security reports, FAO GIEWS
 * Free, no key required.
 */

import { XMLParser } from 'fast-xml-parser';

export const name = 'food_security';
export const description = 'Food security intelligence — WFP HungerMap country data, FEWS NET alerts, FAO and ReliefWeb food crisis reports. Query by country name or ISO code, or get global overview. Free, no key.';

// WFP country IDs for major food-insecure countries (mapped to ISO3)
const WFP_COUNTRY_IDS = {
  AFG: 1, BDI: 14, CAF: 23, COD: 35, ETH: 58, HTI: 83, MLI: 130, MOZ: 142,
  NER: 152, NGA: 155, SDN: 194, SOM: 197, SSD: 200, SYR: 205, UKR: 217, YEM: 244,
  ZWE: 247, PAK: 163, MMR: 141, KEN: 108, TZA: 208, UGA: 216,
};

const FEWS_FEEDS = [
  { url: 'https://fews.net/fews-news/feed', source: 'FEWS NET' },
  { url: 'https://reliefweb.int/updates/rss.xml?appname=osint-mcp', source: 'ReliefWeb' },
];

export async function run(_ctx, params) {
  const query = (params.query || '').trim().toLowerCase();
  const limit = Math.min(Number(params.limit || 20), 100);
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' });

  const results = {};
  const errors = [];

  // 1. WFP HungerMap country data
  let wfpData = [];
  try {
    const countriesResp = await fetch('https://api.hungermapdata.org/v2/countries', {
      headers: { Accept: 'application/json', 'User-Agent': 'osint-mcp/1.0' },
      signal: AbortSignal.timeout(15000),
    });
    if (countriesResp.ok) {
      const countries = await countriesResp.json();
      let targets = Array.isArray(countries?.countries) ? countries.countries : [];

      if (query) {
        targets = targets.filter((c) =>
          (c.country_name || '').toLowerCase().includes(query) ||
          (c.iso3 || '').toLowerCase() === query.toUpperCase()
        );
      } else {
        // Return countries with highest food insecurity
        targets = targets.filter((c) => c.food_insecurity_population > 0);
        targets.sort((a, b) => (b.food_insecurity_share || 0) - (a.food_insecurity_share || 0));
        targets = targets.slice(0, 30);
      }

      wfpData = targets.map((c) => ({
        country: c.country_name || '',
        iso3: c.iso3 || '',
        region: c.region || '',
        insecurePopulation: c.food_insecurity_population || null,
        insecureShare: c.food_insecurity_share ? `${Math.round(c.food_insecurity_share * 100)}%` : null,
        phase: c.ipc_phase || null,
        dataDate: c.date || '',
        source: 'WFP HungerMap',
      }));
      results.wfp = wfpData;
    }
  } catch (err) {
    errors.push(`WFP: ${err.message}`);
  }

  // 2. ReliefWeb food security reports (POST API)
  try {
    const rwQuery = query ? `${query} food security` : 'food crisis hunger famine';
    const rwResp = await fetch('https://api.reliefweb.int/v1/reports?appname=osint-mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        query: { value: rwQuery, operator: 'OR' },
        filter: { field: 'theme.name', value: 'Food and Nutrition' },
        fields: { include: ['title', 'date', 'country', 'source', 'url', 'summary'] },
        sort: ['date.created:desc'],
        limit: 15,
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (rwResp.ok) {
      const rwData = await rwResp.json();
      results.reports = (rwData?.data || []).map((r) => ({
        title: r.fields?.title || '',
        url: r.fields?.url?.url || r.fields?.url || '',
        date: r.fields?.date?.created || '',
        country: (r.fields?.country || []).map((c) => c.name || c).join(', '),
        source: (r.fields?.source || []).map((s) => s.name || s).join(', ') || 'ReliefWeb',
        summary: (r.fields?.summary || '').slice(0, 300),
      }));
    }
  } catch (err) {
    errors.push(`ReliefWeb: ${err.message}`);
  }

  // 3. FEWS NET RSS
  const rssResults = await Promise.allSettled(
    FEWS_FEEDS.map(async ({ url, source }) => {
      const resp = await fetch(url, {
        headers: { 'User-Agent': 'osint-mcp/1.0' },
        signal: AbortSignal.timeout(12000),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const xml = await resp.text();
      const parsed = parser.parse(xml) || {};
      const channel = parsed.rss?.channel || parsed.feed;
      if (!channel) throw new Error('no channel');
      const rawItems = channel.item || channel.entry || [];
      const items = Array.isArray(rawItems) ? rawItems : [rawItems].filter(Boolean);
      return { source, items };
    })
  );

  let newsItems = [];
  for (const r of rssResults) {
    if (r.status !== 'fulfilled') continue;
    const { source, items } = r.value;
    for (const item of items) {
      const title = String(item.title || '');
      const desc = String(item.description || item.summary || '');
      const text = `${title} ${desc}`.toLowerCase();
      const isFoodRelated = /food|hunger|famine|crisis|malnut|harvest|crop|drought|flood/i.test(text);
      if (!isFoodRelated) continue;
      if (query && !text.includes(query)) continue;
      newsItems.push({
        title,
        url: item.link?.['@_href'] || item.link || '',
        pubDate: item.pubDate || item.published || '',
        summary: desc.replace(/<[^>]*>/g, '').slice(0, 200),
        source,
      });
    }
  }
  newsItems.sort((a, b) => new Date(b.pubDate || 0) - new Date(a.pubDate || 0));
  results.news = newsItems.slice(0, limit);

  return {
    query: query || 'global',
    results,
    errors: errors.length ? errors : undefined,
    source: 'WFP HungerMap + FEWS NET + ReliefWeb',
    note: 'IPC Phase: 1=Minimal, 2=Stressed, 3=Crisis, 4=Emergency, 5=Famine',
  };
}

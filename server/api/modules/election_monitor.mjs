/**
 * Election Monitor — electoral events and democracy tracking
 * Sources: ReliefWeb election reports, IFES (International Foundation for Electoral Systems),
 *          NDI (National Democratic Institute), Carter Center, OSCE ODIHR RSS
 * Free, no key required.
 */

import { XMLParser } from 'fast-xml-parser';

export const name = 'election_monitor';
export const description = 'Election monitoring — upcoming elections, results, fraud alerts, and observation mission reports. Aggregates ReliefWeb, OSCE ODIHR, Carter Center, NDI, IFES. Query by country name or "upcoming". Free.';

const FEEDS = [
  { url: 'https://www.osce.org/odihr/elections/feed', source: 'OSCE ODIHR' },
  { url: 'https://www.cartercenter.org/news/features/e/democracy/index.xml', source: 'Carter Center' },
  { url: 'https://www.ndi.org/rss.xml', source: 'NDI' },
  { url: 'https://www.ifes.org/rss.xml', source: 'IFES' },
];

export async function run(_ctx, params) {
  const query = (params.query || '').trim().toLowerCase();
  const limit = Math.min(Number(params.limit || 30), 100);

  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' });

  // Fetch RSS feeds in parallel
  const rssResults = await Promise.allSettled(
    FEEDS.map(async ({ url, source }) => {
      const resp = await fetch(url, {
        headers: { Accept: 'application/rss+xml, application/xml, text/xml, */*', 'User-Agent': 'osint-mcp/1.0' },
        signal: AbortSignal.timeout(15000),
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

  // Fetch ReliefWeb API (POST) for election reports
  let reliefwebItems = [];
  try {
    const rwQuery = query || 'election';
    const rwResp = await fetch('https://api.reliefweb.int/v1/reports?appname=osint-mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        query: { value: `${rwQuery} election vote democracy`, operator: 'OR' },
        fields: { include: ['title', 'date', 'country', 'source', 'url'] },
        sort: ['date.created:desc'],
        limit: 15,
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (rwResp.ok) {
      const rwData = await rwResp.json();
      reliefwebItems = (rwData?.data || []).map((r) => ({
        title: r.fields?.title || '',
        url: r.fields?.url?.url || r.fields?.url || '',
        pubDate: r.fields?.date?.created || '',
        summary: '',
        source: (r.fields?.source || []).map((s) => s.name || s).join(', ') || 'ReliefWeb',
        country: (r.fields?.country || []).map((c) => c.name || c).join(', '),
        type: 'report',
      }));
    }
  } catch { /* non-fatal */ }

  let articles = [...reliefwebItems];

  for (const r of rssResults) {
    if (r.status !== 'fulfilled') continue;
    const { source, items } = r.value;
    for (const item of items) {
      const title = String(item.title || '');
      const desc = String(item.description || item.summary || item.content || '');
      const text = `${title} ${desc}`.toLowerCase();
      if (query && !text.includes(query)) continue;
      articles.push({
        title,
        url: item.link?.['@_href'] || item.link || item.guid || '',
        pubDate: item.pubDate || item.published || item.updated || '',
        summary: desc.replace(/<[^>]*>/g, '').slice(0, 300),
        source,
        country: '',
        type: 'news',
      });
    }
  }

  articles.sort((a, b) => new Date(b.pubDate || 0) - new Date(a.pubDate || 0));

  return {
    query: query || 'elections',
    total: articles.length,
    articles: articles.slice(0, limit),
    sources: ['ReliefWeb', ...FEEDS.map((f) => f.source)],
    source: 'Election Monitor (RSS + ReliefWeb)',
    note: 'Covers election observation missions, results, fraud alerts, and democracy indicators.',
  };
}

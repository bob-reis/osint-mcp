/**
 * Nuclear & Arms Control Status — RSS aggregator
 * Sources: Bulletin of Atomic Scientists, Arms Control Association,
 *          Federation of American Scientists, NTI, SIPRI, IAEA
 * Free, no key required.
 */

import { XMLParser } from 'fast-xml-parser';

export const name = 'nuclear_status';
export const description = 'Nuclear & arms control intelligence — aggregates Bulletin of Atomic Scientists, Arms Control Association, FAS, NTI, SIPRI, and IAEA news. Tracks nuclear weapons, treaties, proliferation, arms control. Free.';

const FEEDS = [
  { url: 'https://thebulletin.org/feed/', source: 'Bulletin of Atomic Scientists' },
  { url: 'https://www.armscontrol.org/feed', source: 'Arms Control Association' },
  { url: 'https://fas.org/blogs/security/feed/', source: 'Federation of American Scientists' },
  { url: 'https://www.nti.org/feed/', source: 'Nuclear Threat Initiative' },
  { url: 'https://www.sipri.org/media/press-release/feed', source: 'SIPRI' },
  { url: 'https://www.iaea.org/feeds/topnewsstories.xml', source: 'IAEA' },
];

const NUCLEAR_KEYWORDS = ['nuclear', 'warhead', 'missile', 'uranium', 'plutonium', 'nonproliferation', 'deterrence', 'arms control', 'treaty', 'npt', 'ctbt', 'new start', 'INF', 'hypersonic', 'icbm', 'slbm', 'proliferation', 'disarmament', 'sanctions', 'enrichment'];

export async function run(_ctx, params) {
  const query = (params.query || '').trim().toLowerCase();
  const limit = Math.min(Number(params.limit || 30), 100);
  const nuclearOnly = params.nuclear_only !== false && params.nuclear_only !== 'false';

  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' });

  const results = await Promise.allSettled(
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

  let articles = [];
  for (const r of results) {
    if (r.status !== 'fulfilled') continue;
    const { source, items } = r.value;
    for (const item of items) {
      const title = String(item.title || '');
      const desc = String(item.description || item.summary || item.content || '');
      const text = `${title} ${desc}`.toLowerCase();

      const matchesQuery = !query || text.includes(query);
      const isNuclear = nuclearOnly ? NUCLEAR_KEYWORDS.some((k) => text.includes(k)) : true;
      if (!matchesQuery || !isNuclear) continue;

      articles.push({
        title,
        url: item.link?.['@_href'] || item.link || item.guid || '',
        pubDate: item.pubDate || item.published || item.updated || '',
        summary: desc.replace(/<[^>]*>/g, '').slice(0, 300),
        source,
        nuclearTerms: NUCLEAR_KEYWORDS.filter((k) => text.includes(k)).slice(0, 5),
      });
    }
  }

  // Sort by date desc
  articles.sort((a, b) => new Date(b.pubDate || 0) - new Date(a.pubDate || 0));

  return {
    query: query || 'nuclear/arms control',
    total: articles.length,
    articles: articles.slice(0, limit),
    sources: FEEDS.map((f) => f.source),
    source: 'Nuclear & Arms Control RSS Feeds',
  };
}

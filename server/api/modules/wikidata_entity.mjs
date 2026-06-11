/**
 * Wikidata Entity Lookup
 * Free, no key required. Uses the Wikidata API (not SPARQL for simplicity).
 * Returns structured facts about countries, people, organizations, events.
 */

export const name = 'wikidata_entity';
export const description = 'Wikidata structured entity lookup — countries, people, organizations, companies. Returns demographics, coordinates, relations, descriptions. Query by name (e.g. "Russia", "SpaceX", "Vladimir Putin"). Free, no key.';

const LANG = 'en';

export async function run(_ctx, params) {
  const query = (params.query || '').trim();
  if (!query) throw new Error('query required: entity name (e.g. "Iran", "Elon Musk", "NATO")');
  const limit = Math.min(Number(params.limit || 5), 20);

  // Step 1: Search for entity IDs
  const searchUrl = new URL('https://www.wikidata.org/w/api.php');
  searchUrl.searchParams.set('action', 'wbsearchentities');
  searchUrl.searchParams.set('search', query);
  searchUrl.searchParams.set('language', LANG);
  searchUrl.searchParams.set('limit', String(limit));
  searchUrl.searchParams.set('format', 'json');
  searchUrl.searchParams.set('type', 'item');

  const searchResp = await fetch(searchUrl.toString(), {
    headers: { Accept: 'application/json', 'User-Agent': 'osint-mcp/1.0 (https://github.com/osint-mcp)' },
    signal: AbortSignal.timeout(15000),
  });
  if (!searchResp.ok) throw new Error(`Wikidata search HTTP ${searchResp.status}`);
  const searchData = await searchResp.json();
  const candidates = Array.isArray(searchData?.search) ? searchData.search : [];
  if (!candidates.length) return { query, entities: [], source: 'Wikidata' };

  // Step 2: Fetch entity details for top results
  const ids = candidates.slice(0, Math.min(3, limit)).map((c) => c.id).join('|');
  const entityUrl = new URL('https://www.wikidata.org/w/api.php');
  entityUrl.searchParams.set('action', 'wbgetentities');
  entityUrl.searchParams.set('ids', ids);
  entityUrl.searchParams.set('languages', LANG);
  entityUrl.searchParams.set('props', 'labels|descriptions|aliases|claims|sitelinks/urls');
  entityUrl.searchParams.set('sitefilter', 'enwiki');
  entityUrl.searchParams.set('format', 'json');

  const entityResp = await fetch(entityUrl.toString(), {
    headers: { Accept: 'application/json', 'User-Agent': 'osint-mcp/1.0' },
    signal: AbortSignal.timeout(15000),
  });
  if (!entityResp.ok) throw new Error(`Wikidata entities HTTP ${entityResp.status}`);
  const entityData = await entityResp.json();

  const CLAIM_PROPS = {
    P31: 'instanceOf', P27: 'country', P17: 'country', P36: 'capital',
    P37: 'officialLanguage', P1082: 'population', P2046: 'area',
    P30: 'continent', P856: 'website', P18: 'image', P569: 'birthDate',
    P570: 'deathDate', P21: 'sex', P106: 'occupation', P1: 'notableFor',
    P39: 'positionHeld', P6: 'headOfGov', P35: 'headOfState', P159: 'headquarters',
    P571: 'inception', P576: 'dissolved', P452: 'industry', P169: 'ceo',
  };

  const entities = Object.entries(entityData?.entities || {}).map(([id, ent]) => {
    const label = ent.labels?.[LANG]?.value || '';
    const description = ent.descriptions?.[LANG]?.value || '';
    const aliases = (ent.aliases?.[LANG] || []).map((a) => a.value).slice(0, 5);
    const wikiUrl = ent.sitelinks?.enwiki?.url || `https://www.wikidata.org/wiki/${id}`;

    // Extract claim values
    const facts = {};
    const claims = ent.claims || {};
    for (const [propId, propName] of Object.entries(CLAIM_PROPS)) {
      const claimList = claims[propId];
      if (!claimList?.length) continue;
      const values = claimList
        .filter((c) => c.mainsnak?.snaktype === 'value')
        .map((c) => {
          const v = c.mainsnak.datavalue?.value;
          if (!v) return null;
          if (typeof v === 'string') return v;
          if (typeof v === 'number') return v;
          if (v?.text) return v.text;
          if (v?.amount) return parseFloat(String(v.amount).replace('+', ''));
          if (v?.time) return v.time.replace(/^(\+|-)/, '').split('T')[0];
          if (v?.['entity-type'] === 'item') return `wd:${v.id}`;
          return JSON.stringify(v);
        })
        .filter(Boolean);
      if (values.length) facts[propName] = values.length === 1 ? values[0] : values;
    }

    // Resolve entity labels for item-type values
    const unresolvedIds = Object.values(facts)
      .flat()
      .filter((v) => typeof v === 'string' && v.startsWith('wd:'))
      .map((v) => v.replace('wd:', ''));

    return { id, label, description, aliases, wikiUrl, facts, unresolvedWdIds: unresolvedIds };
  });

  return {
    query,
    entities,
    source: 'Wikidata',
    note: 'Entity IDs (wd:Q...) in facts can be resolved with another query for full labels.',
  };
}

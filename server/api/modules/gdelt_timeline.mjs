/**
 * GDELT Timeline API v2 — news volume over time for any topic
 * Free, no key required. Measures media attention spikes.
 * Smoothing window reduces noise; timespans: DAY, WEEK, MONTH, YEAR, etc.
 */

export const name = 'gdelt_timeline';
export const description = 'GDELT v2 timeline — media volume over time for any topic/region. Detects news spikes and attention surges. Query with keywords (e.g. "Iran nuclear", "Ukraine"). Free, no key.';

export async function run(_ctx, params) {
  const query = (params.query || '').trim();
  if (!query) throw new Error('query required: keywords to track (e.g. "Gaza conflict" or "Taiwan Strait")');
  const timespan = (params.timespan || 'MONTH').toUpperCase();
  const smoothing = Math.min(Number(params.smoothing || 3), 30);
  const mode = params.mode || 'timelinevol'; // timelinevol | timelinelang | timelinecountry | timelinevolraw

  const url = new URL(`https://api.gdeltproject.org/api/v2/timeline/${mode}.json`);
  url.searchParams.set('query', query);
  url.searchParams.set('timespan', timespan);
  url.searchParams.set('smoothing', String(smoothing));
  url.searchParams.set('format', 'json');

  const resp = await fetch(url.toString(), {
    headers: { Accept: 'application/json', 'User-Agent': 'osint-mcp/1.0' },
    signal: AbortSignal.timeout(25000),
  });
  if (!resp.ok) throw new Error(`GDELT Timeline HTTP ${resp.status}`);
  const data = await resp.json();

  const series = data?.timeline || [];

  // Find peak, detect anomalies (values > 2 std devs above mean)
  const allValues = series.map((p) => Number(p?.value ?? 0));
  const mean = allValues.length ? allValues.reduce((a, b) => a + b, 0) / allValues.length : 0;
  const stddev = allValues.length
    ? Math.sqrt(allValues.reduce((sum, v) => sum + (v - mean) ** 2, 0) / allValues.length)
    : 0;

  const anomalyThreshold = mean + 2 * stddev;
  const peak = allValues.length ? Math.max(...allValues) : 0;
  const peakPoint = series.find((p) => Number(p?.value ?? 0) === peak);

  const normalized = series.map((p) => ({
    date: String(p?.date || '').replace(/(\d{4})(\d{2})(\d{2}).*/, '$1-$2-$3'),
    value: Number(p?.value ?? 0),
    anomaly: Number(p?.value ?? 0) > anomalyThreshold,
  }));

  return {
    query,
    timespan,
    smoothing,
    mode,
    stats: {
      mean: Math.round(mean * 1000) / 1000,
      stddev: Math.round(stddev * 1000) / 1000,
      peak,
      peakDate: peakPoint ? String(peakPoint.date || '').replace(/(\d{4})(\d{2})(\d{2}).*/, '$1-$2-$3') : '',
      anomalyPoints: normalized.filter((p) => p.anomaly).length,
    },
    timeline: normalized,
    source: 'GDELT v2 Timeline API',
    note: 'Value = normalized article volume (not raw count). Anomaly = > 2σ above mean.',
  };
}

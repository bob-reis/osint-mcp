# osint-mcp

**94 OSINT tools for AI agents — via Model Context Protocol.**

Wraps 45+ live data sources (news, cyber threats, aircraft, maritime, sanctions, geopolitical events, economics, and more) into a single MCP server queryable by Claude, GPT-4, or any MCP-compatible agent.

```
AI Agent (Claude / GPT / Gemini / local LLM)
    ↓ MCP
osint-mcp  ─→  /api/headless  ─→  55+ RSS feeds, 45+ APIs
```

No API keys required for core functionality. Free-tier keys unlock financial, aviation, conflict, and dark-web modules.

---

## Quick Start

**Docker (recommended):**
```bash
docker compose up
# MCP endpoint: http://localhost:8892/mcp
```

**Development:**
```bash
# Terminal 1 — headless server (port 3000)
cd server && npm install && npm run dev

# Terminal 2 — MCP server (stdio)
cd mcp && uv sync && uv run osint-mcp

# Or as HTTP:
cd mcp && uv run osint-mcp --transport http --host 0.0.0.0 --port 8892
```

**Verify:**
```bash
curl http://localhost:8892/health
curl "http://127.0.0.1:3000/api/headless?module=list&format=json"
```

---

## Tool Categories

| Category | Tools | Highlights |
|----------|-------|------------|
| **Aggregate** | 3 | `intelligence_report` — 14+ modules in one call |
| **Aircraft** | 1 | FlightRadar24: 400+ aircraft/region, routes, military |
| **Cyber** | 7 | CISA KEV, ransomware, ThreatFox, NVD CVEs |
| **Natural Events** | 7 | USGS earthquakes, GDACS disasters, NOAA storms |
| **News & Intel** | 12 | 55+ RSS sources across 7 thematic categories |
| **Economics** | 7 | FRED, BIS rates/FX, World Bank, IMF |
| **Sanctions** | 2 | OFAC SDN + OpenSanctions (78K entities, 40+ lists) |
| **Maritime** | 3 | Chokepoints, AIS vessels, submarine cables |
| **Cyber Intel** | 4 | MITRE ATT&CK, GreyNoise, cert transparency, WHOIS |
| **Geolocation** | 3 | Geocode, satellite imagery, Sentinel-2 |
| **Military** | 1 | USNI Fleet tracker (US Navy positions) |
| **Financial** | 4 | FMP quotes/profiles/ratios (requires FMP_API_KEY) |
| **Trade** | 2 | UN Comtrade flows, World Bank WITS tariffs |
| **Research** | 3 | arXiv, Hacker News, tech events |
| **OSINT Enrichment** | 6 | BGP routing, offshore leaks, ACLED, IntelX |

Full tool reference: [`docs/tools.md`](docs/tools.md)
Agent system prompt: [`docs/agent-prompt.md`](docs/agent-prompt.md)

---

## Configuration

Copy `server/.env.example` → `server/.env.local`. All keys optional — missing keys return a clear error on the affected tool only.

| Key | Unlocks | Free tier |
|-----|---------|-----------|
| `FRED_API_KEY` | `get_fred_series` | Yes — [fred.stlouisfed.org](https://fred.stlouisfed.org/docs/api/api_key.html) |
| `FMP_API_KEY` | `get_fmp_*` (4 tools) | Yes — [financialmodelingprep.com](https://site.financialmodelingprep.com/developer) |
| `FAA_NOTAM_API_KEY` | `get_notams` | Yes — [api.faa.gov](https://api.faa.gov) |
| `ACLED_ACCESS_TOKEN` | `get_acled_conflicts` | Yes (researchers) — [acleddata.com](https://acleddata.com/register/) |
| `INTELX_API_KEY` | `get_intelx` | Yes — [intelx.io](https://intelx.io/signup) |
| `AISSTREAM_API_KEY` | `get_ais_vessels` | Yes — [aisstream.io](https://aisstream.io) |

MCP auth: set `OSINT_MCP_API_KEY` to require Bearer token on the HTTP endpoint.

---

## Systemd Deployment (Linux)

Run both services as systemd units so they start automatically on boot.

**1. Install npm dependencies (one-time):**
```bash
cd server && npm install
cd ../mcp && uv sync
```

**2. Install the service files:**
```bash
cp mcp/deploy/osint-headless.service /etc/systemd/system/
cp mcp/deploy/osint-mcp-8892.service /etc/systemd/system/osint-mcp.service
```

**3. Configure `/etc/default/osint-mcp`:**
```bash
HEADLESS_BASE_URL=http://127.0.0.1:3000
HEADLESS_TIMEOUT=60
OSINT_MCP_API_KEY=your-secret-key-here
```

**4. Enable and start:**
```bash
systemctl daemon-reload
systemctl enable osint-headless osint-mcp
systemctl start osint-headless osint-mcp
```

**5. Wire up your MCP client** (`claude_desktop_config.json`, Qwen settings, etc.):
```json
{
  "osint-remote": {
    "httpUrl": "http://127.0.0.1:8892/mcp",
    "headers": { "Authorization": "Bearer your-secret-key-here" }
  }
}
```

---

## Adding a New Tool

One entry in `mcp/src/osint_mcp/tools/__init__.py`:

```python
{
    "tool_name": "get_my_module",
    "module_id": "my_module_id",
    "description": "What this returns.",
    "required_params": {"query": str},   # optional
    "param_map": {"query": "symbol"},    # optional rename
},
```

See `CLAUDE.md` (local, gitignored) for the full development guide.

---

## Architecture

```
mcp/
  src/osint_mcp/
    server.py          ← FastMCP entry point, auth wiring
    client.py          ← HeadlessClient (async httpx → /api/headless)
    tools/__init__.py  ← TOOL_REGISTRY + _make_tool_fn() + _apply_filters()
    tools/aggregate.py ← intelligence_report, query_modules, health_check
    resources.py       ← MCP browsable URIs (osint://news, osint://cyber, …)

server/
  api/headless.js      ← module dispatcher
  api/modules/         ← plugin modules (auto-discovered .mjs files)
  vite.config.ts       ← Vite + VITE_VARIANT build system
```

`server/` is a fork of [WorldMonitor headless](https://github.com/koala73/worldmonitor). See [`docs/comparison.md`](docs/comparison.md) for what we added on top.

---

## License

Server: AGPL-3.0 (upstream WorldMonitor). MCP layer: MIT.

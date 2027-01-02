<img src="docs/assets/logo.png" alt="LLM Pricing Radar" width="56" align="left" />

# LLM Pricing Radar

[![Live Dashboard](https://img.shields.io/badge/Live%20Dashboard-GitHub%20Pages-DDFF55?style=for-the-badge&logo=githubpages&logoColor=002233&labelColor=002233)](https://jdombriz.github.io/llm-pricing-radar/)
[![Daily Pricing Sync](https://github.com/JDombriz/llm-pricing-radar/actions/workflows/update-pricing.yml/badge.svg)](https://github.com/JDombriz/llm-pricing-radar/actions/workflows/update-pricing.yml)
[![Python 3.10+ stdlib](https://img.shields.io/badge/Python-3.10%2B%20(stdlib%20only)-11425D?style=flat-square&logo=python&logoColor=F6F2E8)](src/pipeline.py)
[![License: MIT](https://img.shields.io/badge/License-MIT-C0D6EA?style=flat-square)](LICENSE)

Automated daily tracker, auditable monthly cost simulator, and open-data index for Large Language Model APIs—combining **OpenRouter's live models API**, **LiteLLM's cost & context window map**, and **ECB reference FX rates (Frankfurter)**.

**[Open Live Dashboard → https://jdombriz.github.io/llm-pricing-radar/](https://jdombriz.github.io/llm-pricing-radar/)**

---

## Architecture

```mermaid
flowchart LR
    OR[OpenRouter API] --> Fetch[src/fetch.py]
    LL[LiteLLM Cost Map] --> Fetch
    FX[ECB / Frankfurter FX] --> Fetch
    Fetch --> Norm[src/normalize.py]
    Norm --> Diff[src/diff_engine.py]
    Diff --> Build[src/build_site.py]
    Build --> Data[(data/ & docs/data/)]
    Data --> UI[docs/index.html + app.js]
    GHA[GitHub Actions · 06:17 UTC] --> Fetch
    GHA --> Pages[GitHub Pages]
```

## Key Features (`v1.3.0` · v3/v4 Suite Standard)

- **Zero-Dependency Python ETL (`src/`):** Pure Python standard library pipeline (`urllib`, `json`, `csv`, `statistics`). Folds `:batch` variants into base models, classifies tasks (`text`, `code`, `image`, `audio_video`) and `modality`, records per-tariff `pricing_sources` (`OpenRouter`, `OpenRouter :batch`, `LiteLLM`) + `source_url`, flags combined Batch + Caching support (`supports_batch_and_cache` on Anthropic), tracks daily diffs, and fetches daily ECB `USD → EUR` exchange rates.
- **v4 Tabular Direct-Manipulation UX (`docs/`):**
  - **Variance-Aware Monochromatic Heatmaps:** Log-scaled lime/teal pills (`.hm-pill`) on Context, Input, Output, Blended, and Est. / Month—automatically degrading constant / zero-variance filtered columns to neutral `hm-lvl-0`.
  - **Click-to-Filter Cells & Active Chips:** Click any Provider, Tier, or Capability cell inside the table to toggle filters without opening the drawer, with active outline rings and dismissible `×` chips in `#table-subbar`.
  - **Inline Dual-Range Blended Price Slider:** Stepped `$0 – $80+` range control (`#price-range-min` / `#price-range-max`) synced with chips and `Clear filters`.
  - **Persisted Column Visibility Picker:** `Columns ▾` popover (`lpr-cols-v1` in `localStorage`) with Reset and `Escape` / outside-click close.
  - **Micro-Icons & Affordances:** Inline SVG provider micro-icons (`.prov-icon`) and subtle trailing `→` hover arrow per row.
- **Simulator-First & v3 Editorial UX:**
  - **Monthly Cost Simulator:** 4 workload presets (*RAG Chatbot*, *Coding Agent*, *Long-Context Docs*, *Nightly Batch*), **Min. Request Context** selector (`32K+`, `128K+`, `256K+`, `1M+`), compatible-models filter, pinned **Baseline** and **Lowest-cost** rows, **`🔗 Share scenario`** URLs, and line-by-line **Monthly Cost Audit**.
  - **Slide-Over Detail Drawer & Shortlist:** Right-hand drawer with `←`/`→` stepping across filtered rows, `★` Shortlist + personal notes (`lpr-watchlist-v1` / `lpr-notes-v1`), and Markdown export modal.
  - **Cross-Radar & PWA Integration:** Sticky suite nav bar with live pulses (`suite-pulse.js`), bilingual `EN | ES` + live ECB `EUR` banner, MP206 Dark/Light theme, `logo.svg`, `icon-192.png`, `icon-512.png`, `og-card.png`, and `manifest.webmanifest`.

## Open Data Endpoints

Synced daily via GitHub Actions (`cron: "17 6 * * *"`, `06:17 UTC`):

| Dataset | Format | Live URL |
|:--|:--|:--|
| Normalized models & KPIs | JSON | [`latest.json`](https://jdombriz.github.io/llm-pricing-radar/data/latest.json) |
| Full pricing table | CSV | [`prices.csv`](https://jdombriz.github.io/llm-pricing-radar/data/prices.csv) |
| Daily price & catalog diffs | JSON | [`changelog.json`](https://jdombriz.github.io/llm-pricing-radar/data/changelog.json) |
| Historical market snapshots | JSON | [`history.json`](https://jdombriz.github.io/llm-pricing-radar/data/history.json) |

### Scheduling & Manual Sync Note

GitHub Actions' public `schedule` queue does not guarantee exact firing times—especially during the busy `06:00–06:30 UTC` window—so daily syncs can routinely run **~8–9 hours late** (around `14:30–15:15 UTC` / `15:30–16:15 CET`) even when the workflow is completely healthy.

To refresh immediately without waiting for the `schedule` queue, run from **Actions → Run workflow** or:

```bash
gh workflow run update-pricing.yml --repo JDombriz/llm-pricing-radar --ref main
```

Later scheduled runs remain safe and idempotent.

## Project Structure

```text
.
├── .github/workflows/update-pricing.yml   # Daily 06:17 UTC sync + GitHub Pages deploy
├── data/                                  # Committed JSON/CSV snapshots
├── docs/                                  # GitHub Pages static app (zero build step)
│   ├── manifest.webmanifest               # Installable PWA manifest
│   ├── assets/                            # logo.svg, logo.png, icon-192/512.png, og-card.png, pepe.jpg
│   ├── data/                              # Mirrored datasets + offline bootstrap.js
│   ├── index.html
│   ├── styles.css
│   ├── i18n.js
│   ├── charts.js
│   ├── suite-pulse.js
│   └── app.js
├── src/                                   # Zero-dependency Python ETL
│   ├── fetch.py
│   ├── normalize.py
│   ├── diff_engine.py
│   ├── build_site.py
│   └── pipeline.py
└── tests/
    └── test_pipeline.py
```

## Local Usage & Verification

```bash
# Compile check & unit tests
python3 -m py_compile src/*.py tests/*.py
python3 -m unittest discover -s tests -v

# Run live ETL pipeline (OpenRouter + LiteLLM + ECB FX)
python3 -m src.pipeline

# Validate JavaScript syntax
node --check docs/i18n.js docs/charts.js docs/suite-pulse.js docs/app.js docs/data/bootstrap.js
```

Open `docs/index.html` directly in any browser (works offline via `docs/data/bootstrap.js`) or serve locally with `python3 -m http.server -d docs 8080`.

---

## AI Radar Ecosystem

Part of the open AI Radar ecosystem by JDombriz:

- **[AI Radar Suite (Hub)](https://jdombriz.github.io/)** — Unified executive cockpit with live suite signals
- **[AI & WIRED News Radar](https://jdombriz.github.io/ai-news-radar/)** — Daily & weekly curated digest of AI & WIRED developments
- **[AI Deprecation Radar](https://jdombriz.github.io/ai-deprecation-radar/)** — Daily model deprecation, retirement & migration tracker
- **[AI Cloud Status & Uptime Radar](https://jdombriz.github.io/ai-status-radar/)** — Live status, 30d uptime & multi-provider fallback planner
- **[AI Atlas](https://jdombriz.github.io/ai-atlas/)** — Structured AI documentation & learning path

---

## Author

<table>
  <tr>
    <td width="164" valign="top">
      <img src="docs/assets/pepe.jpg" alt="Pepe (José Domingo Dombriz)" width="144" />
    </td>
    <td valign="top">
      <strong>Pepe (José Domingo Dombriz)</strong><br />
      <em>Tech Presales · Business Development · AI Transformation</em><br /><br />
      Over 15 years working at the intersection of technology and business: from full-stack development and project leadership to managing software &amp; automation teams, and today in tech presales, business development, and AI-driven digital transformation—bridging architecture, unit economics, and operational governance.<br /><br />
      <a href="https://www.linkedin.com/in/jos%C3%A9-domingo-dombriz-rodr%C3%ADguez-04b85a170/">LinkedIn</a> ·
      <a href="https://jdombriz.github.io/">AI Radar Hub</a> ·
      <a href="https://jdombriz.github.io/ai-deprecation-radar/">AI Deprecation Radar</a> ·
      <a href="https://jdombriz.github.io/ai-status-radar/">AI Status Radar</a> ·
      <a href="https://jdombriz.github.io/ai-news-radar/">AI News Radar</a> ·
      <a href="https://jdombriz.github.io/ai-atlas/">AI Atlas</a> ·
      <a href="https://github.com/JDombriz">GitHub (@JDombriz)</a>
    </td>
  </tr>
</table>

## License

MIT — see [LICENSE](LICENSE).

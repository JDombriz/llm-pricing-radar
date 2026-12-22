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
    GHA[GitHub Actions · 06:00 UTC] --> Fetch
    GHA --> Pages[GitHub Pages]
```

## Key Features

- **Zero-Dependency Python ETL (`src/`):** Pure Python standard library pipeline (`urllib`, `json`, `csv`, `statistics`). Folds `:batch` variants into base models, classifies Hugging-Face-style tasks (`text`, `code`, `image`, `audio_video`) and `modality`, records per-tariff `pricing_sources` (`OpenRouter`, `OpenRouter :batch`, `LiteLLM`) + `source_url`, flags combined Batch + Caching support (`supports_batch_and_cache` on Anthropic), tracks daily diffs, and fetches daily ECB `USD → EUR` exchange rates.
- **Simulator-First, Meeting-Ready UX (`docs/`):**
  - **Monthly Cost Simulator & Table first:** 4 workload presets (*RAG Chatbot*, *Coding Agent*, *Long-Context Docs*, *Nightly Batch*), human-readable equivalences (pages & daily requests), **Min. Request Context** selector (`32K+`, `128K+`, `256K+`, `1M+`), compatible-models filter, instant **Baseline** search, and **`🔗 Share scenario`** reproducible URLs.
  - **Auditable Cost Math & Honest Framing:** Accounts for 10% cache-write refresh on cached volume, combines Batch + Prompt Caching on Anthropic, displays **1-decimal savings** (never rounded to `100%` for paid models) alongside active assumptions, states clearly that estimates cover **token cost only** (not output quality, accuracy, or latency), and provides a line-by-line **Monthly Cost Audit** + tariff provenance + OpenRouter route link inside every model detail modal.
- **Bilingual `EN | ES` + Live EUR Conversion:** Instant switch between English (`USD`, `en-US`) and Spanish (`EUR`, `es-ES` with `.` thousands grouping and `,` decimals), displaying a prominent ECB FX rate banner in `ES`.
- **Zero-Horizontal-Scroll Table & Visuals:** Fixed desktop layout with sticky header and `scrollbar-gutter: stable`, pinned Row 1 (**Baseline**, blue) and Row 2 (**Lowest-cost filtered model**, green), alphabetical Model `A → Z` sorting, capability legend pills + instant hover tooltips (`👁`, `🔧`, `🧠`, `⚡`, `📦`), empty-state reset, onboarding **Guide** modal, pure SVG charts in the **MP206** Dark & Light palette, and offline `bootstrap.js` support.

## Open Data Endpoints

Updated daily at `06:00 UTC` via GitHub Actions:

| Dataset | Format | Live URL |
|:--|:--|:--|
| Normalized models & KPIs | JSON | [`latest.json`](https://jdombriz.github.io/llm-pricing-radar/data/latest.json) |
| Full pricing table | CSV | [`prices.csv`](https://jdombriz.github.io/llm-pricing-radar/data/prices.csv) |
| Daily price & catalog diffs | JSON | [`changelog.json`](https://jdombriz.github.io/llm-pricing-radar/data/changelog.json) |
| Historical market snapshots | JSON | [`history.json`](https://jdombriz.github.io/llm-pricing-radar/data/history.json) |

## Project Structure

```text
.
├── .github/workflows/update-pricing.yml   # Daily 06:00 UTC sync + GitHub Pages deploy
├── data/                                  # Committed JSON/CSV snapshots
├── docs/                                  # GitHub Pages static app (zero build step)
│   ├── assets/
│   │   ├── logo.png
│   │   └── pepe.jpg
│   ├── data/                              # Mirrored datasets + offline bootstrap.js
│   ├── index.html
│   ├── styles.css
│   ├── i18n.js
│   ├── charts.js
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
node --check docs/i18n.js && node --check docs/charts.js && node --check docs/app.js && node --check docs/data/bootstrap.js
```

Open `docs/index.html` directly in any browser (works offline via `docs/data/bootstrap.js`) or serve locally with `python3 -m http.server -d docs 8080`.

---

## AI Radar Ecosystem

Part of the open AI Radar ecosystem by JDombriz:

- **[AI Deprecation Radar](https://jdombriz.github.io/ai-deprecation-radar/)** — Daily model deprecation, retirement & migration tracker
- **[AI Cloud Status & Uptime Radar](https://jdombriz.github.io/ai-status-radar/)** — Live status, 30d uptime & multi-provider fallback planner
- **[AI & WIRED News Radar](https://jdombriz.github.io/ai-news-radar/)** — Daily & weekly curated digest of AI & WIRED developments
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

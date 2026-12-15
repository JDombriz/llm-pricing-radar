<img src="docs/assets/logo.png" alt="LLM Pricing Radar" width="56" align="left" />

# LLM Pricing Radar

[![Live Dashboard](https://img.shields.io/badge/Live%20Dashboard-GitHub%20Pages-DDFF55?style=for-the-badge&logo=githubpages&logoColor=002233&labelColor=002233)](https://jdombriz.github.io/llm-pricing-radar/)
[![Daily Pricing Sync](https://github.com/JDombriz/llm-pricing-radar/actions/workflows/update-pricing.yml/badge.svg)](https://github.com/JDombriz/llm-pricing-radar/actions/workflows/update-pricing.yml)
[![Python 3.10+ stdlib](https://img.shields.io/badge/Python-3.10%2B%20(stdlib%20only)-11425D?style=flat-square&logo=python&logoColor=F6F2E8)](src/pipeline.py)
[![License: MIT](https://img.shields.io/badge/License-MIT-C0D6EA?style=flat-square)](LICENSE)

Automated daily tracker, interactive monthly cost simulator, and open-data index for Large Language Model APIs—combining **OpenRouter's live models API**, **LiteLLM's cost & context window map**, and **ECB reference FX rates (Frankfurter)**.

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

- **Zero-Dependency Python ETL (`src/`):** Pure Python standard library pipeline (`urllib`, `json`, `csv`, `statistics`). Automatically folds `:batch` variants into their base models, enriches prompt-caching/batch/deprecation metadata from LiteLLM, computes 3:1 blended pricing, classifies tiers (`free`, `budget`, `mid`, `flagship`), tracks daily price diffs, and fetches daily ECB `USD → EUR` exchange rates.
- **Bilingual `EN | ES` + Live EUR Conversion:** Switch between English (`USD`, `en-US`) and Spanish (`EUR`, `es-ES` with `.` thousands grouping and `,` decimals). In `ES` mode, a prominent banner displays the exact ECB conversion rate applied.
- **Interactive Monthly Cost Simulator:**
  - 4 workload presets (*RAG Chatbot*, *Coding Agent*, *Long-Context Docs*, *Nightly Batch*)
  - Real-time human-readable equivalences (estimated pages & daily requests)
  - Prompt caching hit-rate slider, Batch API toggle, and Baseline model selector
  - Live summary strip showing **Your Baseline**, **Cheapest Paid Match**, **Annual Savings**, and a visual cost comparison bar
- **Zero-Horizontal-Scroll Comparison Table:**
  - Fixed desktop layout with sticky headers and `?` help tooltips on `Input / 1M`, `Output / 1M`, and `Blended / 1M`
  - **Row 1** dynamically pins your **Baseline** model (blue) and **Row 2** pins the **Cheapest Paid Match** (green), while remaining models stay sorted alphabetically (`A → Z`) with real-time `Est. / Month` and `vs. Baseline` updates
  - Search, provider dropdown, tier pills, capability icon filters (`👁 Vision`, `🔧 Tools`, `🧠 Reasoning`, `⚡ Caching`, `📦 Batch`), and click-to-inspect detail modal
- **Pure SVG Visualizations & MP206 Theme:** Log-log *Price vs. Context Window* scatter plot and *Median Blended Price by Tier* bar chart, styled in the **MP206** Dark & Light color palette (`#002233`, `#11425D`, `#DDFF55`, `#C0D6EA`, `#C5C0C9`, `#F6F2E8`) with `Inter` + `JetBrains Mono` typography and offline `bootstrap.js` support.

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
# Run unit tests
python3 -m unittest discover -s tests -v

# Run live ETL pipeline (OpenRouter + LiteLLM + ECB FX)
python3 -m src.pipeline

# Validate JavaScript syntax
node --check docs/app.js && node --check docs/data/bootstrap.js
```

Open `docs/index.html` directly in any browser (works offline via `docs/data/bootstrap.js`) or serve locally with `python3 -m http.server -d docs 8080`.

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
      <a href="https://jdombriz.github.io/ai-atlas/">AI Atlas</a> ·
      <a href="https://github.com/JDombriz">GitHub (@JDombriz)</a>
    </td>
  </tr>
</table>

## License

MIT — see [LICENSE](LICENSE).

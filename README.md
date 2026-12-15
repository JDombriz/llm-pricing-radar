# LLM Pricing Radar

Automated daily tracker and interactive cost simulator for Large Language Model APIs, combining **OpenRouter's live models API** with **LiteLLM's cost & context window map**.

**Live Dashboard:** [https://jdombriz.github.io/llm-pricing-radar/](https://jdombriz.github.io/llm-pricing-radar/)

## Architecture

```mermaid
flowchart LR
    OR[OpenRouter API] --> Fetch[src/fetch.py]
    LL[LiteLLM Cost Map] --> Fetch
    Fetch --> Norm[src/normalize.py]
    Norm --> Diff[src/diff_engine.py]
    Diff --> Build[src/build_site.py]
    Build --> Data[(data/ & docs/data/)]
    Data --> UI[docs/index.html + app.js]
    GHA[GitHub Actions 06:00 UTC] --> Fetch
    GHA --> Pages[GitHub Pages]
```

## Features

- **Zero-dependency Python ETL (`src/`)**: Pure Python standard library pipeline fetching, deduplicating (`:batch` variants folded into base models), normalizing (per-1M USD, 3:1 blended pricing, tier classification), and computing daily price diffs.
- **Interactive Dashboard (`docs/`)**:
  - **Market KPIs** & collapsible **Market Changelog**
  - **Monthly Cost Simulator** with 4 workload presets (*RAG Chatbot*, *Coding Agent*, *Long-Context Docs*, *Nightly Batch*), prompt caching hit-rate slider, Batch API toggle, and baseline model comparison
  - **Pure SVG Visualizations**: Log-log *Price vs. Context Window* scatter plot and *Median Blended Price by Tier* chart
  - **Searchable & Sortable Model Table** with capability filters (*Vision*, *Tools*, *Reasoning*, *Caching*, *Batch*) and detail modal
  - **Light & Dark Themes** with offline `bootstrap.js` support
- **Open Data Endpoints**:
  - `docs/data/latest.json`
  - `docs/data/prices.csv`
  - `docs/data/changelog.json`
  - `docs/data/history.json`

## Local Usage

```bash
# Run unit tests
python3 -m unittest discover -s tests -v

# Run live ETL pipeline
python3 -m src.pipeline
```

Then open `docs/index.html` directly in any browser (or serve `docs/` with `python3 -m http.server -d docs 8080`).

## License

MIT — see [LICENSE](LICENSE).

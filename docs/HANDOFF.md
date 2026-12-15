# HANDOFF — LLM Pricing Radar

## Estado del proyecto
- **Repositorio:** `JDombriz/llm-pricing-radar`
- **GitHub Pages:** `https://jdombriz.github.io/llm-pricing-radar/`
- **Stack:** Python 3 (stdlib sin dependencias externas) + HTML/CSS/JS estático en `docs/` + GitHub Actions diario (`06:00 UTC`).

## Arquitectura
- `src/fetch.py`: Descarga `https://openrouter.ai/api/v1/models` y `https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json`.
- `src/normalize.py`: Filtra routers de precio negativo y modificadores (`:nitro`, `:floor`, `:online`, `:exacto`), agrupa `:batch` en su modelo base, enriquece con LiteLLM (caché, batch, deprecación, max output tokens), calcula `blended_per_1m` (75% input / 25% output) y clasifica en `free`, `budget`, `mid`, `flagship`.
- `src/diff_engine.py`: Calcula altas, bajas y cambios significativos de precio (`> 0.0001` USD y `> 0.1%`), actualizando `changelog.json` (máx. 90 días) e `history.json` (máx. 365 días).
- `src/build_site.py`: Exporta `latest.json`, `prices.csv`, `changelog.json` y `history.json` en `data/` y `docs/data/`, además de `docs/data/bootstrap.js` para funcionamiento offline (`file://`).
- `docs/`: Panel interactivo con KPIs, Market Changelog, Simulador de coste mensual, comparador vs. modelo base, gráficos SVG y modal de detalle.

## Comandos de verificación
```bash
# Tests unitarios
python3 -m unittest discover -s tests -v

# Sincronización en vivo
python3 -m src.pipeline

# Validación sintáctica JS
node --check docs/app.js && node --check docs/data/bootstrap.js
```

## Invariantes
- No añadir dependencias externas a `src/` salvo necesidad justificada (el workflow de GitHub Actions no instala `pip`).
- Mantener sincronizados `data/` y `docs/data/` siempre mediante `src/build_site.py`.
- No usar correos personales reales en commits locales (usar el correo `noreply` de GitHub).

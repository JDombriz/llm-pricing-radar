# HANDOFF — LLM Pricing Radar

## Estado del proyecto
- **Repositorio:** `JDombriz/llm-pricing-radar`
- **GitHub Pages:** `https://jdombriz.github.io/llm-pricing-radar/`
- **Stack:** Python 3 (stdlib sin dependencias externas) + HTML/CSS/JS estático en `docs/` + GitHub Actions diario (`06:00 UTC`).

## Arquitectura
- `src/fetch.py`: Descarga `https://openrouter.ai/api/v1/models`, `https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json` y el tipo de cambio diario `USD → EUR` del BCE vía Frankfurter (`https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR`, con fallback seguro `0.92`).
- `src/normalize.py`: Filtra routers de precio negativo y modificadores (`:nitro`, `:floor`, `:online`, `:exacto`), agrupa `:batch` en su modelo base, enriquece con LiteLLM (caché, batch, deprecación, max output tokens), calcula `blended_per_1m` (75% input / 25% output), clasifica en `free`, `budget`, `mid`, `flagship` y guarda `summary.fx`.
- `src/diff_engine.py`: Calcula altas, bajas y cambios significativos de precio (`> 0.0001` USD y `> 0.1%`), actualizando `changelog.json` (máx. 90 días) e `history.json` (máx. 365 días).
- `src/build_site.py`: Exporta `latest.json`, `prices.csv`, `changelog.json` y `history.json` en `data/` y `docs/data/`, además de `docs/data/bootstrap.js` para funcionamiento offline (`file://`).
- `docs/`: Panel interactivo con paleta **MP206** (modo oscuro y claro), tipografía `Inter` + `JetBrains Mono`, selector bilingüe `EN | ES` con conversión automática a `EUR` en `ES` (formato `es-ES` con `useGrouping: "always"` y banner visible de tipo de cambio), simulador de coste mensual, tabla sin scroll horizontal en escritorio (Fila 1 = **Base**, Fila 2 = **Más barata**, resto ordenado alfabéticamente por **Modelo**), tooltips `?`, gráficos SVG, modal de detalle y pie con bio y foto (`docs/assets/pepe.jpg`).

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
- Mantener actualizada la versión cache-bust (`?v=...`) en `docs/index.html` cuando se modifiquen `styles.css` o `app.js`.
- No usar correos personales reales en commits locales (usar el correo `noreply` de GitHub).

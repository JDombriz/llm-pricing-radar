(function () {
  "use strict";

  const PRESETS = {
    rag: { inputM: 50, outputM: 10, cachePct: 40, batch: false },
    coding: { inputM: 80, outputM: 25, cachePct: 60, batch: false },
    longctx: { inputM: 150, outputM: 5, cachePct: 75, batch: false },
    batch: { inputM: 200, outputM: 40, cachePct: 0, batch: true },
  };

  const TIER_COLORS = {
    free: "#22c55e",
    budget: "#4f8cff",
    mid: "#f59e0b",
    flagship: "#a855f7",
  };

  const I18N = {
    en: {
      subtitle: "Live OpenRouter + LiteLLM cost, context & capability index",
      light_mode: "Light mode",
      dark_mode: "Dark mode",
      updated: "Updated",
      kpi_active: "Active Models",
      kpi_providers: "Providers",
      kpi_median: "Median Blended / 1M",
      kpi_median_sub: "3:1 input/output mix",
      kpi_cheapest: "Cheapest Paid Model",
      kpi_largest: "Largest Context",
      paid_free: "{paid} paid · {free} free",
      litellm_matched: "{n} LiteLLM matched",
      changelog_title: "Market Changelog",
      changelog_none: "No history",
      changelog_empty: "No changelog entries recorded yet.",
      changelog_baseline: "Baseline ({date})",
      changelog_events: "{n} events on {date}",
      changelog_baseline_item: "Initial baseline snapshot recorded.",
      changelog_no_changes: "No price or catalog changes detected.",
      sim_title: "Monthly Cost Simulator",
      sim_desc: "Estimate monthly API spend across all models with prompt caching and Batch API discounts.",
      preset_rag: "RAG Chatbot",
      preset_coding: "Coding Agent",
      preset_longctx: "Long-Context Docs",
      preset_batch: "Nightly Batch",
      sim_input_label: "Monthly Input Tokens",
      sim_output_label: "Monthly Output Tokens",
      sim_cache_label: "Cache Hit Rate",
      sim_batch_label: "Use Batch API (where supported)",
      sim_baseline_label: "Compare vs. Baseline Model",
      tip_cache: "Percentage of repeated prompt/context tokens served from cache at a lower rate (on supported models).",
      tip_batch: "Asynchronous processing (usually 24h turnaround) at ~50% lower cost for non-real-time jobs.",
      tip_baseline: "Your current reference model. The table compares every alternative's monthly cost against this baseline.",
      tip_blended: "Weighted average price assuming 75% input tokens and 25% output tokens.",
      equiv_input: "≈ {pages} pages · ~{reqs} req/day",
      equiv_output: "≈ {pages} pages of replies",
      equiv_cache_batch: "Caching disabled when Batch API is active",
      equiv_cache_zero: "No cache discount applied (0%)",
      equiv_cache_pct: "{pct}% of input billed at cached rate",
      sum_baseline_label: "Your Baseline Model",
      sum_cheapest_label: "Cheapest Paid Match",
      sum_savings_label: "Est. Annual Savings",
      sum_per_month: "{cost}/mo",
      sum_per_year: "{cost}/yr",
      sum_vs_baseline: "{pct}% cheaper than baseline",
      sum_none_cheaper: "Baseline is already lowest",
      sum_no_match: "No paid model matches filters",
      search_placeholder: "Search model name or ID (e.g. claude, gpt-4o, deepseek)...",
      all_providers: "All Providers",
      tier_all: "All",
      tier_free: "Free",
      tier_budget: "Budget (≤$0.50)",
      tier_mid: "Mid (≤$3)",
      tier_flagship: "Flagship (>$3)",
      cap_vision: "Vision",
      cap_tools: "Tools",
      cap_reasoning: "Reasoning",
      cap_caching: "Caching",
      cap_batch: "Batch",
      models_count: "{n} models",
      col_model: "Model",
      col_provider: "Provider",
      col_tier: "Tier",
      col_context: "Context",
      col_input: "Input / 1M",
      col_output: "Output / 1M",
      col_blended: "Blended / 1M",
      col_monthly: "Est. / Month",
      col_baseline: "vs. Baseline",
      col_caps: "Capabilities",
      badge_baseline: "Baseline",
      badge_cheapest: "Cheapest paid",
      tier_name_free: "Free",
      tier_name_budget: "Budget",
      tier_name_mid: "Mid",
      tier_name_flagship: "Flagship",
      chart_scatter_title: "Price vs. Context Window (Log-Log)",
      chart_scatter_hint: "Click any point to inspect",
      chart_x_axis: "Context Window (log scale)",
      chart_y_axis: "Blended $/1M (log)",
      tooltip_blended: "Blended",
      tooltip_context: "Context",
      cl_added: "Added",
      cl_removed: "Removed",
      cl_price_drop: "Price drop",
      cl_price_increase: "Price increase",
      chart_tier_title: "Median Blended Price by Tier",
      chart_tier_hint: "USD per 1M tokens (3:1 mix)",
      copy_id: "Copy ID",
      copied: "Copied!",
      modal_tier: "Tier",
      modal_ctx: "Context Window",
      modal_max_out: "Max Output Tokens",
      modal_in: "Input / 1M",
      modal_out: "Output / 1M",
      modal_blend: "Blended / 1M (3:1)",
      modal_cache: "Cache Read / 1M",
      modal_batch: "Batch In / Out / 1M",
      modal_monthly: "Estimated Monthly Cost",
      modal_depr: "Deprecation Date",
      modal_fx: "Applied FX Rate",
      not_supported: "Not supported",
      active: "Active",
    },
    es: {
      subtitle: "Índice en vivo de costes, contexto y capacidades (OpenRouter + LiteLLM)",
      light_mode: "Modo claro",
      dark_mode: "Modo oscuro",
      updated: "Actualizado",
      kpi_active: "Modelos activos",
      kpi_providers: "Proveedores",
      kpi_median: "Mediana combinada / 1M",
      kpi_median_sub: "Mezcla 3:1 entrada/salida",
      kpi_cheapest: "Modelo de pago más barato",
      kpi_largest: "Mayor contexto",
      paid_free: "{paid} de pago · {free} gratis",
      litellm_matched: "{n} en LiteLLM",
      changelog_title: "Registro de cambios del mercado",
      changelog_none: "Sin histórico",
      changelog_empty: "Aún no hay cambios registrados.",
      changelog_baseline: "Línea base ({date})",
      changelog_events: "{n} eventos el {date}",
      changelog_baseline_item: "Instantánea inicial registrada.",
      changelog_no_changes: "Sin cambios de precios ni catálogo.",
      sim_title: "Simulador de coste mensual",
      sim_desc: "Calcula cuánto gastarías al mes en cada modelo según tu volumen, caché y API Batch.",
      preset_rag: "Chatbot RAG",
      preset_coding: "Agente de código",
      preset_longctx: "Docs largos",
      preset_batch: "Batch nocturno",
      sim_input_label: "Tokens de entrada / mes",
      sim_output_label: "Tokens de salida / mes",
      sim_cache_label: "Tasa de acierto caché",
      sim_batch_label: "Usar Batch API (si está disponible)",
      sim_baseline_label: "Comparar contra modelo base",
      tip_cache: "Porcentaje de texto repetido (instrucciones o documentos) que se lee de caché más barato en modelos compatibles.",
      tip_batch: "Procesamiento asíncrono (habitualmente hasta 24h) a ~50% menos coste para tareas que no requieren respuesta inmediata.",
      tip_baseline: "Tu modelo de referencia actual. La tabla compara el coste mensual de cada alternativa frente a este modelo.",
      tip_blended: "Precio medio ponderado asumiendo 75% de tokens de entrada y 25% de salida.",
      equiv_input: "≈ {pages} páginas · ~{reqs} consultas/día",
      equiv_output: "≈ {pages} páginas de respuestas",
      equiv_cache_batch: "Caché desactivada al usar Batch API",
      equiv_cache_zero: "Sin descuento de caché (0%)",
      equiv_cache_pct: "{pct}% de la entrada a tarifa de caché",
      sum_baseline_label: "Tu modelo base",
      sum_cheapest_label: "Alternativa de pago más barata",
      sum_savings_label: "Ahorro anual estimado",
      sum_per_month: "{cost}/mes",
      sum_per_year: "{cost}/año",
      sum_vs_baseline: "{pct}% más barato que el base",
      sum_none_cheaper: "Tu modelo base ya es el más barato",
      sum_no_match: "Ningún modelo de pago coincide con los filtros",
      search_placeholder: "Buscar modelo o ID (ej. claude, gpt-4o, deepseek)...",
      all_providers: "Todos los proveedores",
      tier_all: "Todos",
      tier_free: "Gratis",
      tier_budget: "Económico (≤$0.50)",
      tier_mid: "Medio (≤$3)",
      tier_flagship: "Flagship (>$3)",
      cap_vision: "Visión",
      cap_tools: "Herramientas",
      cap_reasoning: "Razonamiento",
      cap_caching: "Caché",
      cap_batch: "Batch",
      models_count: "{n} modelos",
      col_model: "Modelo",
      col_provider: "Proveedor",
      col_tier: "Gama",
      col_context: "Contexto",
      col_input: "Entrada / 1M",
      col_output: "Salida / 1M",
      col_blended: "Combinado / 1M",
      col_monthly: "Est. / Mes",
      col_baseline: "vs. Base",
      col_caps: "Capacidades",
      badge_baseline: "Base",
      badge_cheapest: "Más barata",
      tier_name_free: "Gratis",
      tier_name_budget: "Económico",
      tier_name_mid: "Medio",
      tier_name_flagship: "Flagship",
      chart_scatter_title: "Precio vs. Ventana de contexto (Log-Log)",
      chart_scatter_hint: "Haz clic en un punto para inspeccionar",
      chart_x_axis: "Ventana de contexto (escala log)",
      chart_y_axis: "Combinado €/1M (log)",
      tooltip_blended: "Combinado",
      tooltip_context: "Contexto",
      cl_added: "Añadido",
      cl_removed: "Retirado",
      cl_price_drop: "Bajada de precio",
      cl_price_increase: "Subida de precio",
      chart_tier_title: "Precio combinado mediano por gama",
      chart_tier_hint: "EUR por 1M tokens (mezcla 3:1)",
      copy_id: "Copiar ID",
      copied: "¡Copiado!",
      modal_tier: "Gama",
      modal_ctx: "Ventana de contexto",
      modal_max_out: "Máx. tokens de salida",
      modal_in: "Entrada / 1M",
      modal_out: "Salida / 1M",
      modal_blend: "Combinado / 1M (3:1)",
      modal_cache: "Lectura caché / 1M",
      modal_batch: "Batch Entr. / Sal. / 1M",
      modal_monthly: "Coste mensual estimado",
      modal_depr: "Fecha de retirada",
      modal_fx: "Tipo de cambio aplicado",
      not_supported: "No soportado",
      active: "Activo",
    },
  };

  const state = {
    latest: null,
    changelog: [],
    history: [],
    lang: "en",
    search: "",
    provider: "",
    tier: "all",
    caps: new Set(),
    sortKey: "name",
    sortDir: "asc",
    sim: { ...PRESETS.rag },
    baselineId: "",
    cheapestPaidModel: null,
  };

  function t(key, vars = {}) {
    const dict = I18N[state.lang] || I18N.en;
    let str = dict[key] ?? I18N.en[key] ?? key;
    for (const [k, v] of Object.entries(vars)) {
      str = str.replaceAll(`{${k}}`, String(v));
    }
    return str;
  }

  function tierLabel(tierKey) {
    return t("tier_name_" + String(tierKey || "").toLowerCase());
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getFxInfo() {
    return state.latest?.summary?.fx || { usd_to_eur: 0.92, date: null, source: "fallback" };
  }

  function isEur() {
    return state.lang === "es";
  }

  function convertCurrency(usdVal) {
    if (usdVal === null || usdVal === undefined || Number.isNaN(usdVal)) return usdVal;
    return isEur() ? usdVal * getFxInfo().usd_to_eur : usdVal;
  }

  function formatFxRateText() {
    const fx = getFxInfo();
    const rateStr = Number(fx.usd_to_eur || 0.92).toLocaleString("es-ES", {
      minimumFractionDigits: 4,
      maximumFractionDigits: 4,
    });
    const srcLabel = fx.source === "ECB (Frankfurter)" ? "BCE" : (fx.source || "ref.");
    const datePart = fx.date ? ` (${fx.date})` : "";
    return `1 USD = ${rateStr} EUR · ${srcLabel}${datePart}`;
  }

  function renderFxBanner() {
    const banner = document.getElementById("fx-banner");
    if (!banner) return;
    if (!isEur()) {
      banner.hidden = true;
      return;
    }
    banner.hidden = false;
    document.getElementById("fx-banner-rate").textContent = formatFxRateText();
  }

  function getLocale() {
    return state.lang === "es" ? "es-ES" : "en-US";
  }

  function fmtNum(val, minDec = 0, maxDec = minDec) {
    return Number(val).toLocaleString(getLocale(), {
      minimumFractionDigits: minDec,
      maximumFractionDigits: maxDec,
      useGrouping: "always",
    });
  }

  function fmtUsd(val, decimals = 3) {
    if (val === null || val === undefined || Number.isNaN(val)) return "—";
    const converted = convertCurrency(val);
    if (converted === 0) return isEur() ? "0,00 €" : "$0.00";
    const d = converted < 0.01 ? 4 : decimals;
    const formatted = fmtNum(converted, d, d);
    return isEur() ? `${formatted} €` : `$${formatted}`;
  }

  function fmtMonthly(val) {
    if (val === null || val === undefined || Number.isNaN(val)) return "—";
    const converted = convertCurrency(val);
    if (converted === 0) return isEur() ? "0,00 €" : "$0.00";
    let formatted;
    if (converted < 1) {
      formatted = fmtNum(converted, 3, 3);
    } else if (converted < 100) {
      formatted = fmtNum(converted, 2, 2);
    } else {
      formatted = fmtNum(Math.round(converted), 0, 0);
    }
    return isEur() ? `${formatted} €` : `$${formatted}`;
  }

  function fmtCtx(tokens) {
    if (!tokens) return "—";
    if (tokens >= 1_000_000) return fmtNum(tokens / 1_000_000, 0, 1) + "M";
    if (tokens >= 1_000) return fmtNum(Math.round(tokens / 1_000), 0, 0) + "K";
    return fmtNum(tokens, 0, 0);
  }

  function computeMonthlyCost(model) {
    const { inputM, outputM, cachePct, batch } = state.sim;
    const useBatch = batch && model.supports_batch && model.batch_input_per_1m !== null && model.batch_output_per_1m !== null;
    const inRate = useBatch ? model.batch_input_per_1m : model.input_per_1m;
    const outRate = useBatch ? model.batch_output_per_1m : model.output_per_1m;

    let inputCost = inputM * inRate;
    if (!useBatch && cachePct > 0 && model.supports_prompt_caching && model.cache_read_per_1m !== null) {
      const hitRatio = cachePct / 100;
      inputCost = inputM * ((1 - hitRatio) * inRate + hitRatio * model.cache_read_per_1m);
    }
    const outputCost = outputM * outRate;
    return inputCost + outputCost;
  }

  function applyStaticI18n() {
    document.documentElement.lang = state.lang;
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      el.textContent = t(el.dataset.i18n);
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
      el.setAttribute("placeholder", t(el.dataset.i18nPlaceholder));
    });
    document.querySelectorAll("[data-i18n-tip]").forEach((el) => {
      el.setAttribute("data-tip", t(el.dataset.i18nTip));
    });
    const theme = document.documentElement.getAttribute("data-theme") || "dark";
    document.getElementById("theme-toggle").textContent = theme === "dark" ? t("light_mode") : t("dark_mode");
    document.getElementById("lang-toggle").textContent = state.lang === "en" ? "ES" : "EN";
  }

  function initTheme() {
    const saved = localStorage.getItem("lpr-theme") || "dark";
    document.documentElement.setAttribute("data-theme", saved);
    const btn = document.getElementById("theme-toggle");
    btn.addEventListener("click", () => {
      const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      localStorage.setItem("lpr-theme", next);
      btn.textContent = next === "dark" ? t("light_mode") : t("dark_mode");
    });
  }

  function updateTierButtonLabels() {
    if (!isEur()) {
      document.querySelector('.tier-btn[data-tier="budget"]').textContent = t("tier_budget");
      document.querySelector('.tier-btn[data-tier="mid"]').textContent = t("tier_mid");
      document.querySelector('.tier-btn[data-tier="flagship"]').textContent = t("tier_flagship");
      return;
    }
    const low = fmtUsd(0.50, 2);
    const high = fmtUsd(3.00, 2);
    document.querySelector('.tier-btn[data-tier="budget"]').textContent = `Económico (≤${low})`;
    document.querySelector('.tier-btn[data-tier="mid"]').textContent = `Medio (≤${high})`;
    document.querySelector('.tier-btn[data-tier="flagship"]').textContent = `Flagship (>${high})`;
  }

  function initLang() {
    state.lang = localStorage.getItem("lpr-lang") || "en";
    applyStaticI18n();
    document.getElementById("lang-toggle").addEventListener("click", () => {
      state.lang = state.lang === "en" ? "es" : "en";
      localStorage.setItem("lpr-lang", state.lang);
      applyStaticI18n();
      if (state.latest) {
        renderFxBanner();
        updateTierButtonLabels();
        populateBaselineOptions();
        renderKPIs();
        renderChangelog();
        renderTierChart();
        renderTable(false);
      }
    });
  }

  async function loadData() {
    if (window.__LLM_PRICING_BOOTSTRAP__) {
      const b = window.__LLM_PRICING_BOOTSTRAP__;
      state.latest = b.latest;
      state.changelog = b.changelog || [];
      state.history = b.history || [];
      return;
    }
    const [latest, changelog, history] = await Promise.all([
      fetch("./data/latest.json").then((r) => r.json()),
      fetch("./data/changelog.json").then((r) => r.json()).catch(() => []),
      fetch("./data/history.json").then((r) => r.json()).catch(() => []),
    ]);
    state.latest = latest;
    state.changelog = changelog;
    state.history = history;
  }

  function renderKPIs() {
    const s = state.latest.summary;
    document.getElementById("last-updated-badge").textContent = `${t("updated")} ${s.date}`;
    document.getElementById("kpi-total-models").textContent = fmtNum(s.total_models, 0);
    document.getElementById("kpi-paid-free").textContent = t("paid_free", {
      paid: fmtNum(s.paid_models, 0),
      free: fmtNum(s.free_models, 0),
    });
    document.getElementById("kpi-providers").textContent = fmtNum(s.provider_count, 0);
    document.getElementById("kpi-litellm").textContent = t("litellm_matched", {
      n: fmtNum(s.litellm_matched_count, 0),
    });
    document.getElementById("kpi-median-blended").textContent = fmtUsd(s.median_blended_per_1m);

    if (s.cheapest_paid_model) {
      document.getElementById("kpi-cheapest-price").textContent = fmtUsd(s.cheapest_paid_model.blended_per_1m, 4);
      document.getElementById("kpi-cheapest-name").textContent = s.cheapest_paid_model.name;
    }
    if (s.largest_context_model) {
      document.getElementById("kpi-largest-ctx").textContent = fmtCtx(s.largest_context_model.context_length);
      document.getElementById("kpi-largest-name").textContent = s.largest_context_model.name;
    }
  }

  function renderChangelog() {
    const list = document.getElementById("changelog-list");
    const badge = document.getElementById("changelog-summary-badge");

    if (!state.changelog.length) {
      badge.textContent = t("changelog_none");
      list.innerHTML = `<p class='section-desc'>${escapeHtml(t("changelog_empty"))}</p>`;
      return;
    }

    const latestDiff = state.changelog[0];
    const st = latestDiff.stats || {};
    if (latestDiff.is_baseline) {
      badge.textContent = t("changelog_baseline", { date: latestDiff.date });
    } else {
      const total = (st.added_count || 0) + (st.removed_count || 0) + (st.price_drops_count || 0) + (st.price_increases_count || 0);
      badge.textContent = t("changelog_events", { n: total, date: latestDiff.date });
    }

    list.innerHTML = state.changelog
      .slice(0, 14)
      .map((entry) => {
        const items = [];
        if (entry.is_baseline) {
          items.push(`<li>${escapeHtml(t("changelog_baseline_item"))}</li>`);
        } else {
          for (const a of entry.added || []) {
            items.push(`<li><strong>${escapeHtml(t("cl_added"))}:</strong> ${escapeHtml(a.name)} (${escapeHtml(a.provider)}) — ${fmtUsd(a.blended_per_1m)}/1M</li>`);
          }
          for (const r of entry.removed || []) {
            items.push(`<li><strong>${escapeHtml(t("cl_removed"))}:</strong> ${escapeHtml(r.name)} (${escapeHtml(r.provider)})</li>`);
          }
          for (const c of entry.price_changes || []) {
            const sign = c.blended_pct_change > 0 ? "+" : "";
            const changeLabel = c.direction === "drop" ? t("cl_price_drop") : t("cl_price_increase");
            items.push(
              `<li><strong>${escapeHtml(changeLabel)}:</strong> ${escapeHtml(c.name)} ` +
              `${fmtUsd(c.old_blended_per_1m)} → ${fmtUsd(c.new_blended_per_1m)} (${sign}${fmtNum(c.blended_pct_change, 2)}%)</li>`
            );
          }
          if (!items.length) {
            items.push(`<li>${escapeHtml(t("changelog_no_changes"))}</li>`);
          }
        }
        return `
          <div class="changelog-day">
            <div class="changelog-day-head">
              <strong>${escapeHtml(entry.date)}</strong>
              <span class="badge badge-muted">${entry.is_baseline ? t("badge_baseline") : `${items.length}`}</span>
            </div>
            <ul class="changelog-items">${items.join("")}</ul>
          </div>
        `;
      })
      .join("");
  }

  function populateBaselineOptions() {
    const baseSelect = document.getElementById("sim-baseline");
    const paidModels = state.latest.models.filter((m) => m.blended_per_1m > 0);
    const preferred = paidModels.find((m) => m.id === "openai/gpt-4o") ||
      paidModels.find((m) => m.id.includes("gpt-4o")) ||
      paidModels.find((m) => m.id.includes("claude")) ||
      paidModels[0];

    const currentId = state.baselineId || (preferred ? preferred.id : "");
    baseSelect.innerHTML = "";
    for (const m of paidModels) {
      const opt = document.createElement("option");
      opt.value = m.id;
      opt.textContent = `${m.provider}: ${m.name} (${fmtUsd(m.blended_per_1m)}/1M)`;
      baseSelect.appendChild(opt);
    }
    if (currentId) {
      state.baselineId = currentId;
      baseSelect.value = currentId;
    }
  }

  function populateDropdowns() {
    const models = state.latest.models;
    const providers = Array.from(new Set(models.map((m) => m.provider))).sort();
    const provSelect = document.getElementById("provider-filter");
    for (const p of providers) {
      const opt = document.createElement("option");
      opt.value = p;
      opt.textContent = p;
      provSelect.appendChild(opt);
    }
    populateBaselineOptions();
  }

  function getFilteredModels() {
    const q = state.search.trim().toLowerCase();
    return state.latest.models.filter((m) => {
      if (q && !m.name.toLowerCase().includes(q) && !m.id.toLowerCase().includes(q) && !m.provider.toLowerCase().includes(q)) {
        return false;
      }
      if (state.provider && m.provider !== state.provider) return false;
      if (state.tier !== "all" && m.tier !== state.tier) return false;
      for (const cap of state.caps) {
        if (!m[cap]) return false;
      }
      return true;
    });
  }

  function renderSimMeta(filteredRows, baselineModel, baselineCost) {
    const { inputM, outputM, cachePct, batch } = state.sim;
    const inPages = fmtNum(Math.round(inputM * 750), 0);
    const inReqs = fmtNum(Math.round((inputM * 1_000_000) / (30 * 1000)), 0);
    const outPages = fmtNum(Math.round(outputM * 750), 0);

    document.getElementById("sim-input-equiv").textContent = t("equiv_input", { pages: inPages, reqs: inReqs });
    document.getElementById("sim-output-equiv").textContent = t("equiv_output", { pages: outPages });
    document.getElementById("sim-cache-equiv").textContent = batch
      ? t("equiv_cache_batch")
      : cachePct === 0
        ? t("equiv_cache_zero")
        : t("equiv_cache_pct", { pct: cachePct });

    // Summary bar
    if (baselineModel) {
      document.getElementById("sim-sum-baseline-cost").textContent = t("sum_per_month", { cost: fmtMonthly(baselineCost) });
      document.getElementById("sim-sum-baseline-name").textContent = `${baselineModel.provider}: ${baselineModel.name}`;
    } else {
      document.getElementById("sim-sum-baseline-cost").textContent = "—";
      document.getElementById("sim-sum-baseline-name").textContent = "—";
    }

    const paidRows = filteredRows.filter((r) => r.blended_per_1m > 0);
    if (paidRows.length) {
      const cheapest = paidRows.reduce((best, cur) => (cur.monthly_cost < best.monthly_cost ? cur : best), paidRows[0]);
      state.cheapestPaidModel = cheapest;
      document.getElementById("sim-sum-cheapest-cost").textContent = t("sum_per_month", { cost: fmtMonthly(cheapest.monthly_cost) });
      document.getElementById("sim-sum-cheapest-name").textContent = `${cheapest.provider}: ${cheapest.name}`;

      if (baselineCost > 0 && cheapest.monthly_cost < baselineCost) {
        const annualSave = (baselineCost - cheapest.monthly_cost) * 12;
        const pctSave = fmtNum(Math.round(((baselineCost - cheapest.monthly_cost) / baselineCost) * 100), 0);
        document.getElementById("sim-sum-savings-annual").textContent = t("sum_per_year", { cost: fmtMonthly(annualSave) });
        document.getElementById("sim-sum-savings-pct").textContent = t("sum_vs_baseline", { pct: pctSave });
      } else {
        document.getElementById("sim-sum-savings-annual").textContent = fmtMonthly(0);
        document.getElementById("sim-sum-savings-pct").textContent = t("sum_none_cheaper");
      }
    } else {
      state.cheapestPaidModel = null;
      document.getElementById("sim-sum-cheapest-cost").textContent = "—";
      document.getElementById("sim-sum-cheapest-name").textContent = t("sum_no_match");
      document.getElementById("sim-sum-savings-annual").textContent = "—";
      document.getElementById("sim-sum-savings-pct").textContent = "—";
    }
  }

  function buildRowHtml(m, options = {}) {
    const { isPinnedCheapest = false, isBaseline = false } = options;
    const tierBadgeClass =
      m.tier === "free" ? "badge-green" :
      m.tier === "budget" ? "badge-accent" :
      m.tier === "mid" ? "badge-amber" : "badge-red";

    let deltaHtml = "<span class='badge badge-muted'>—</span>";
    if (m.vs_baseline !== null) {
      if (m.id === state.baselineId) {
        deltaHtml = `<span class="badge badge-accent">${escapeHtml(t("badge_baseline"))}</span>`;
      } else if (m.vs_baseline <= -1) {
        deltaHtml = `<span class="badge badge-green">${fmtNum(m.vs_baseline, 1)}%</span>`;
      } else if (m.vs_baseline >= 1) {
        deltaHtml = `<span class="badge badge-red">+${fmtNum(m.vs_baseline, 1)}%</span>`;
      } else {
        deltaHtml = "<span class='badge badge-muted'>~0%</span>";
      }
    }

    const caps = [];
    if (m.supports_vision) caps.push(`<span class='cap-tag'>${escapeHtml(t("cap_vision"))}</span>`);
    if (m.supports_tools) caps.push(`<span class='cap-tag'>${escapeHtml(t("cap_tools"))}</span>`);
    if (m.supports_reasoning) caps.push(`<span class='cap-tag'>${escapeHtml(t("cap_reasoning"))}</span>`);
    if (m.supports_prompt_caching) caps.push(`<span class='cap-tag'>${escapeHtml(t("cap_caching"))}</span>`);
    if (m.supports_batch) caps.push(`<span class='cap-tag'>${escapeHtml(t("cap_batch"))}</span>`);

    const rowClass = isPinnedCheapest
      ? ' class="cheapest-row"'
      : isBaseline
        ? ' class="baseline-row"'
        : "";

    const pinnedTag = isPinnedCheapest
      ? `<span class="badge badge-green pinned-tag">${escapeHtml(t("badge_cheapest"))}</span>`
      : "";

    return `
      <tr${rowClass} data-model-id="${escapeHtml(m.id)}">
        <td class="model-name-cell" title="${escapeHtml(m.id)}">${escapeHtml(m.name)}${pinnedTag}</td>
        <td>${escapeHtml(m.provider)}</td>
        <td><span class="badge ${tierBadgeClass}">${escapeHtml(tierLabel(m.tier))}</span></td>
        <td class="num">${fmtCtx(m.context_length)}</td>
        <td class="num">${fmtUsd(m.input_per_1m, 3)}</td>
        <td class="num">${fmtUsd(m.output_per_1m, 3)}</td>
        <td class="num"><strong>${fmtUsd(m.blended_per_1m, 3)}</strong></td>
        <td class="num col-sim-highlight"><strong>${fmtMonthly(m.monthly_cost)}</strong></td>
        <td class="num col-sim-highlight">${deltaHtml}</td>
        <td><div class="cap-tags">${caps.join("")}</div></td>
      </tr>
    `;
  }

  function renderTable(flashSim = false) {
    const tbody = document.getElementById("models-tbody");
    const baselineModel = state.latest.models.find((m) => m.id === state.baselineId);
    const baselineCost = baselineModel ? computeMonthlyCost(baselineModel) : 0;

    const rows = getFilteredModels().map((m) => {
      const monthlyCost = computeMonthlyCost(m);
      let vsBaseline = null;
      if (baselineCost > 0) {
        vsBaseline = ((monthlyCost - baselineCost) / baselineCost) * 100;
      }
      return { ...m, monthly_cost: monthlyCost, vs_baseline: vsBaseline };
    });

    renderSimMeta(rows, baselineModel, baselineCost);

    rows.sort((a, b) => {
      const key = state.sortKey;
      const dir = state.sortDir === "asc" ? 1 : -1;

      // Keep paid models ranked above $0.00 free models when sorting by cost
      if (key === "monthly_cost" || key === "vs_baseline" || key === "blended_per_1m") {
        const aFree = a.blended_per_1m === 0;
        const bFree = b.blended_per_1m === 0;
        if (aFree !== bFree) return aFree ? 1 : -1;
      }

      const va = a[key];
      const vb = b[key];
      if (va === null || va === undefined) return 1;
      if (vb === null || vb === undefined) return -1;
      if (typeof va === "string") return va.localeCompare(vb) * dir;
      if (va !== vb) return (va - vb) * dir;

      if (a.blended_per_1m !== b.blended_per_1m) {
        return a.blended_per_1m - b.blended_per_1m;
      }
      return a.name.localeCompare(b.name);
    });

    document.getElementById("results-count").textContent = t("models_count", { n: fmtNum(rows.length, 0) });

    let pinnedHtml = "";
    const pinnedIds = new Set();
    if (baselineModel) {
      const pinnedBaseline = { ...baselineModel, monthly_cost: baselineCost, vs_baseline: 0 };
      pinnedHtml += buildRowHtml(pinnedBaseline, { isBaseline: true });
      pinnedIds.add(baselineModel.id);
    }
    if (state.cheapestPaidModel && !pinnedIds.has(state.cheapestPaidModel.id)) {
      pinnedHtml += buildRowHtml(state.cheapestPaidModel, { isPinnedCheapest: true });
      pinnedIds.add(state.cheapestPaidModel.id);
    }

    const bodyRows = rows.filter((r) => !pinnedIds.has(r.id));

    tbody.innerHTML =
      pinnedHtml +
      bodyRows
        .map((m) => buildRowHtml(m, {}))
        .join("");

    if (flashSim) {
      tbody.classList.remove("sim-flash");
      void tbody.offsetWidth;
      tbody.classList.add("sim-flash");
    }

    renderScatterChart(rows);
  }

  function renderScatterChart(models) {
    const wrap = document.getElementById("scatter-chart-wrap");
    const pts = models.filter((m) => m.blended_per_1m > 0 && m.context_length > 0);
    const W = 640;
    const H = 290;
    const pad = { top: 20, right: 20, bottom: 38, left: 56 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    if (!pts.length) {
      wrap.innerHTML = `<p class='section-desc'>${escapeHtml(t("sum_no_match"))}</p>`;
      return;
    }

    const minX = Math.log10(Math.max(1000, Math.min(...pts.map((m) => m.context_length))));
    const maxX = Math.log10(Math.max(...pts.map((m) => m.context_length)));
    const minY = Math.log10(Math.max(0.005, Math.min(...pts.map((m) => m.blended_per_1m))));
    const maxY = Math.log10(Math.max(...pts.map((m) => m.blended_per_1m)));

    const xScale = (ctx) => {
      const lx = Math.log10(Math.max(1000, ctx));
      const span = maxX - minX || 1;
      return pad.left + ((lx - minX) / span) * plotW;
    };
    const yScale = (price) => {
      const ly = Math.log10(Math.max(0.005, price));
      const span = maxY - minY || 1;
      return pad.top + plotH - ((ly - minY) / span) * plotH;
    };

    const yTicks = [0.01, 0.1, 1, 10, 50].filter((v) => Math.log10(v) >= minY - 0.2 && Math.log10(v) <= maxY + 0.2);
    const xTicks = [8192, 32768, 131072, 1000000].filter((v) => Math.log10(v) >= minX - 0.2 && Math.log10(v) <= maxX + 0.2);

    const gridLines = [
      ...yTicks.map((v) => {
        const y = yScale(v).toFixed(1);
        const label = isEur()
          ? fmtNum(convertCurrency(v), 0, 2) + "€"
          : "$" + fmtNum(v, 0, 2);
        return `<line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="var(--border)" stroke-dasharray="3,3" />
                <text x="${pad.left - 8}" y="${y}" fill="var(--text-muted)" font-size="10" text-anchor="end" dominant-baseline="middle">${label}</text>`;
      }),
      ...xTicks.map((v) => {
        const x = xScale(v).toFixed(1);
        return `<line x1="${x}" y1="${pad.top}" x2="${x}" y2="${H - pad.bottom}" stroke="var(--border)" stroke-dasharray="3,3" />
                <text x="${x}" y="${H - pad.bottom + 15}" fill="var(--text-muted)" font-size="10" text-anchor="middle">${fmtCtx(v)}</text>`;
      }),
    ].join("");

    const circles = pts
      .map((m) => {
        const cx = xScale(m.context_length).toFixed(1);
        const cy = yScale(m.blended_per_1m).toFixed(1);
        const fill = TIER_COLORS[m.tier] || "#4f8cff";
        return `<circle class="scatter-pt" data-model-id="${escapeHtml(m.id)}" cx="${cx}" cy="${cy}" r="4.5" fill="${fill}" fill-opacity="0.82" stroke="var(--surface)" stroke-width="1" style="cursor:pointer" />`;
      })
      .join("");

    wrap.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Price versus Context Window scatter plot">
        ${gridLines}
        <text x="${W / 2}" y="${H - 4}" fill="var(--text-muted)" font-size="11" text-anchor="middle">${escapeHtml(t("chart_x_axis"))}</text>
        <text x="14" y="${H / 2}" fill="var(--text-muted)" font-size="11" text-anchor="middle" transform="rotate(-90 14 ${H / 2})">${escapeHtml(t("chart_y_axis"))}</text>
        ${circles}
      </svg>
    `;

    const tooltip = document.getElementById("chart-tooltip");
    wrap.querySelectorAll(".scatter-pt").forEach((el) => {
      const mid = el.getAttribute("data-model-id");
      const model = state.latest.models.find((m) => m.id === mid);
      if (!model) return;
      el.addEventListener("mouseenter", (ev) => {
        tooltip.innerHTML = `
          <strong>${escapeHtml(model.name)}</strong><br>
          ${escapeHtml(model.provider)} · ${escapeHtml(tierLabel(model.tier))}<br>
          ${escapeHtml(t("tooltip_blended"))}: <strong>${fmtUsd(model.blended_per_1m)}/1M</strong><br>
          ${escapeHtml(t("tooltip_context"))}: ${fmtCtx(model.context_length)}
        `;
        tooltip.hidden = false;
        tooltip.style.left = ev.clientX + 12 + "px";
        tooltip.style.top = ev.clientY + 12 + "px";
      });
      el.addEventListener("mousemove", (ev) => {
        tooltip.style.left = ev.clientX + 12 + "px";
        tooltip.style.top = ev.clientY + 12 + "px";
      });
      el.addEventListener("mouseleave", () => {
        tooltip.hidden = true;
      });
      el.addEventListener("click", () => openModal(model));
    });
  }

  function renderTierChart() {
    const wrap = document.getElementById("tier-chart-wrap");
    const medians = state.latest.summary.tier_medians || {};
    const counts = state.latest.summary.tier_counts || {};
    const tiers = ["budget", "mid", "flagship"];
    const maxVal = Math.max(...tiers.map((tKey) => medians[tKey] || 0), 1);

    const W = 440;
    const H = 290;
    const pad = { top: 24, right: 20, bottom: 44, left: 48 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;
    const barW = plotW / tiers.length * 0.56;
    const step = plotW / tiers.length;

    const bars = tiers
      .map((tierKey, i) => {
        const val = medians[tierKey] || 0;
        const barH = (val / maxVal) * plotH;
        const x = pad.left + i * step + (step - barW) / 2;
        const y = pad.top + plotH - barH;
        const color = TIER_COLORS[tierKey] || "#4f8cff";
        return `
          <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="6" fill="${color}" fill-opacity="0.88" />
          <text x="${(x + barW / 2).toFixed(1)}" y="${(y - 6).toFixed(1)}" fill="var(--text)" font-size="11" font-weight="600" text-anchor="middle">${fmtUsd(val, 2)}</text>
          <text x="${(x + barW / 2).toFixed(1)}" y="${H - 22}" fill="var(--text)" font-size="11" text-anchor="middle">${escapeHtml(tierLabel(tierKey))}</text>
          <text x="${(x + barW / 2).toFixed(1)}" y="${H - 8}" fill="var(--text-muted)" font-size="10" text-anchor="middle">${fmtNum(counts[tierKey] || 0, 0)}</text>
        `;
      })
      .join("");

    wrap.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Median Blended Price by Tier bar chart">
        <line x1="${pad.left}" y1="${pad.top + plotH}" x2="${W - pad.right}" y2="${pad.top + plotH}" stroke="var(--border)" />
        ${bars}
      </svg>
    `;
  }

  function openModal(model) {
    document.getElementById("modal-provider").textContent = model.provider;
    document.getElementById("modal-title").textContent = model.name;
    document.getElementById("modal-id").textContent = model.id;

    const items = [
      [t("modal_tier"), tierLabel(model.tier)],
      [t("modal_ctx"), fmtCtx(model.context_length)],
      [t("modal_max_out"), model.max_output_tokens ? fmtCtx(model.max_output_tokens) : "—"],
      [t("modal_in"), fmtUsd(model.input_per_1m, 4)],
      [t("modal_out"), fmtUsd(model.output_per_1m, 4)],
      [t("modal_blend"), fmtUsd(model.blended_per_1m, 4)],
      [t("modal_cache"), model.cache_read_per_1m !== null ? fmtUsd(model.cache_read_per_1m, 4) : t("not_supported")],
      [t("modal_batch"), model.supports_batch ? `${fmtUsd(model.batch_input_per_1m, 3)} / ${fmtUsd(model.batch_output_per_1m, 3)}` : t("not_supported")],
      [t("modal_monthly"), fmtMonthly(computeMonthlyCost(model))],
      [t("modal_depr"), model.deprecation_date || t("active")],
    ];
    if (isEur()) {
      items.push([t("modal_fx"), formatFxRateText()]);
    }

    document.getElementById("modal-body").innerHTML = items
      .map(([label, val]) => `<div class="detail-item"><span>${escapeHtml(label)}</span><strong>${escapeHtml(val)}</strong></div>`)
      .join("");

    document.getElementById("model-modal").hidden = false;
  }

  function bindEvents() {
    document.getElementById("changelog-toggle").addEventListener("click", (ev) => {
      const btn = ev.currentTarget;
      const expanded = btn.getAttribute("aria-expanded") === "true";
      btn.setAttribute("aria-expanded", String(!expanded));
      document.getElementById("changelog-body").hidden = expanded;
    });

    const setSortHeaderUI = () => {
      document.querySelectorAll("th.sortable").forEach((el) => {
        el.classList.remove("sort-asc", "sort-desc");
        if (el.dataset.sort === state.sortKey) {
          el.classList.add(state.sortDir === "asc" ? "sort-asc" : "sort-desc");
        }
      });
    };

    const syncSimUI = () => {
      document.getElementById("sim-input-m").value = state.sim.inputM;
      document.getElementById("sim-input-m-val").textContent = state.sim.inputM + "M";
      document.getElementById("sim-output-m").value = state.sim.outputM;
      document.getElementById("sim-output-m-val").textContent = state.sim.outputM + "M";
      document.getElementById("sim-cache-pct").value = state.sim.cachePct;
      document.getElementById("sim-cache-pct-val").textContent = state.sim.cachePct + "%";
      document.getElementById("sim-batch-toggle").checked = state.sim.batch;
      renderTable(true);
    };

    document.querySelectorAll(".preset-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".preset-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.sim = { ...PRESETS[btn.dataset.preset] };
        syncSimUI();
      });
    });

    document.getElementById("sim-input-m").addEventListener("input", (e) => {
      state.sim.inputM = Number(e.target.value);
      syncSimUI();
    });
    document.getElementById("sim-output-m").addEventListener("input", (e) => {
      state.sim.outputM = Number(e.target.value);
      syncSimUI();
    });
    document.getElementById("sim-cache-pct").addEventListener("input", (e) => {
      state.sim.cachePct = Number(e.target.value);
      syncSimUI();
    });
    document.getElementById("sim-batch-toggle").addEventListener("change", (e) => {
      state.sim.batch = e.target.checked;
      syncSimUI();
    });
    document.getElementById("sim-baseline").addEventListener("change", (e) => {
      state.baselineId = e.target.value;
      renderTable(true);
    });

    document.getElementById("sim-sum-cheapest-card").addEventListener("click", () => {
      if (state.cheapestPaidModel) openModal(state.cheapestPaidModel);
    });

    document.querySelectorAll(".help-tip").forEach((btn) => {
      btn.addEventListener("click", (e) => e.stopPropagation());
    });

    document.getElementById("search-input").addEventListener("input", (e) => {
      state.search = e.target.value;
      renderTable(false);
    });
    document.getElementById("provider-filter").addEventListener("change", (e) => {
      state.provider = e.target.value;
      renderTable(false);
    });

    document.querySelectorAll(".tier-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".tier-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.tier = btn.dataset.tier;
        renderTable(false);
      });
    });

    document.querySelectorAll(".cap-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const cap = btn.dataset.cap;
        if (state.caps.has(cap)) {
          state.caps.delete(cap);
          btn.classList.remove("active");
        } else {
          state.caps.add(cap);
          btn.classList.add("active");
        }
        renderTable(false);
      });
    });

    document.querySelectorAll("th.sortable").forEach((th) => {
      th.addEventListener("click", () => {
        const key = th.dataset.sort;
        if (state.sortKey === key) {
          state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
        } else {
          state.sortKey = key;
          state.sortDir = "asc";
        }
        setSortHeaderUI();
        renderTable(false);
      });
    });

    document.getElementById("models-tbody").addEventListener("click", (e) => {
      const tr = e.target.closest("tr[data-model-id]");
      if (!tr) return;
      const model = state.latest.models.find((m) => m.id === tr.dataset.modelId);
      if (model) openModal(model);
    });

    const modal = document.getElementById("model-modal");
    document.getElementById("modal-close").addEventListener("click", () => {
      modal.hidden = true;
    });
    modal.addEventListener("click", (e) => {
      if (e.target === modal) modal.hidden = true;
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !modal.hidden) modal.hidden = true;
    });
    document.getElementById("modal-copy-id").addEventListener("click", async () => {
      const idText = document.getElementById("modal-id").textContent;
      try {
        await navigator.clipboard.writeText(idText);
        const btn = document.getElementById("modal-copy-id");
        btn.textContent = t("copied");
        setTimeout(() => {
          btn.textContent = t("copy_id");
        }, 1400);
      } catch (_) {}
    });
  }

  async function boot() {
    initTheme();
    initLang();
    await loadData();
    renderFxBanner();
    updateTierButtonLabels();
    populateDropdowns();
    renderKPIs();
    renderChangelog();
    renderTierChart();
    bindEvents();
    renderTable(false);
  }

  boot().catch((err) => {
    console.error("Failed to initialize LLM Pricing Radar:", err);
  });
})();

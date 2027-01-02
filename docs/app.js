(function () {
  "use strict";

  const PRESETS = {
    rag: { inputM: 50, outputM: 10, cachePct: 40, batch: false, reqSize: 32000 },
    coding: { inputM: 80, outputM: 25, cachePct: 60, batch: false, reqSize: 32000 },
    longctx: { inputM: 150, outputM: 5, cachePct: 75, batch: false, reqSize: 128000 },
    batch: { inputM: 200, outputM: 40, cachePct: 0, batch: true, reqSize: 0 },
  };

  const TIER_COLORS = {
    free: "var(--chart-free)",
    budget: "var(--chart-budget)",
    mid: "var(--chart-mid)",
    flagship: "var(--chart-flagship)",
  };

  const I18N = window.LPR_I18N || { en: {}, es: {} };

  function safeStorageGet(key) {
    try {
      return localStorage.getItem(key);
    } catch (_) {
      return null;
    }
  }

  function safeStorageSet(key, val) {
    try {
      localStorage.setItem(key, val);
    } catch (_) {}
  }

  function safeStorageRemove(key) {
    try {
      localStorage.removeItem(key);
    } catch (_) {}
  }

  function formatModelDisplay(m) {
    const name = String(m?.name || m?.id || "");
    const provider = String(m?.provider || "");
    if (provider && name.toLowerCase().startsWith(provider.toLowerCase() + ":")) {
      return name;
    }
    return provider ? `${provider}: ${name}` : name;
  }

  const WATCHLIST_KEY = "lpr-watchlist-v1";
  const NOTES_KEY = "lpr-notes-v1";
  const COLS_KEY = "lpr-cols-v1";
  const TOGGLEABLE_COLS = ["provider", "tier", "context", "input", "output", "blended", "monthly", "baseline", "caps"];
  const PRICE_STOPS = [0, 0.05, 0.10, 0.25, 0.50, 1, 2, 3, 5, 10, 20, 40, 80, Infinity];

  function loadJsonSet(key) {
    try {
      const arr = JSON.parse(safeStorageGet(key) || "[]");
      return new Set(Array.isArray(arr) ? arr : []);
    } catch (_) {
      return new Set();
    }
  }
  function saveJsonSet(key, setObj) {
    safeStorageSet(key, JSON.stringify(Array.from(setObj)));
  }
  function loadJsonMap(key) {
    try {
      const obj = JSON.parse(safeStorageGet(key) || "{}");
      return obj && typeof obj === "object" && !Array.isArray(obj) ? obj : {};
    } catch (_) {
      return {};
    }
  }

  const state = {
    latest: null,
    changelog: [],
    history: [],
    lang: "en",
    search: "",
    provider: "",
    tier: "all",
    category: "all",
    caps: new Set(),
    priceMinIdx: 0,
    priceMaxIdx: PRICE_STOPS.length - 1,
    hiddenCols: new Set(Array.from(loadJsonSet(COLS_KEY)).filter((c) => TOGGLEABLE_COLS.includes(c))),
    sortKey: "name",
    sortDir: "asc",
    activePreset: "rag",
    compatOnly: true,
    sim: { ...PRESETS.rag },
    baselineId: "",
    crossDepr: null,
    crossStatus: null,
    baselineQuery: "",
    cheapestPaidModel: null,
    modalModel: null,
    onlyWatchlist: false,
    filtersOpen: false,
    watchlist: loadJsonSet(WATCHLIST_KEY),
    notes: loadJsonMap(NOTES_KEY),
    lastSortedRows: [],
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

  function categoryLabel(catKey) {
    const key = "cat_" + String(catKey || "text");
    return t(key);
  }

  function isMediaCategory() {
    return state.category === "image" || state.category === "audio_video";
  }

  let lastFocusedBeforeModal = null;

  function isCompatibleWithPreset(model, presetKey) {
    const cat = model.task_category || "text";
    if (cat !== "text" && cat !== "code") return false;
    const reqSize = state.sim.reqSize || 0;
    if (reqSize > 0 && (model.context_length || 0) < reqSize) return false;
    if (presetKey === "coding") return Boolean(model.supports_tools);
    if (presetKey === "batch") return Boolean(model.supports_batch);
    return true;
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
    const d = converted < 0.01 ? 4 : converted >= 1 ? 2 : decimals;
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

  function computeMonthlyBreakdown(model) {
    const { inputM, outputM, cachePct, batch } = state.sim;
    const useBatch = batch && model.supports_batch && model.batch_input_per_1m !== null && model.batch_output_per_1m !== null;
    const inRate = useBatch ? model.batch_input_per_1m : model.input_per_1m;
    const outRate = useBatch ? model.batch_output_per_1m : model.output_per_1m;

    const canCache = model.supports_prompt_caching && model.cache_read_per_1m !== null && cachePct > 0;
    const applyCache = canCache && (!useBatch || Boolean(model.supports_batch_and_cache));

    let stdInM = inputM;
    let cacheReadM = 0;
    let cacheWriteM = 0;

    if (applyCache) {
      cacheReadM = inputM * (cachePct / 100);
      const uncachedM = Math.max(0, inputM - cacheReadM);
      if (model.cache_write_per_1m !== null && model.cache_write_per_1m > 0) {
        cacheWriteM = Math.min(uncachedM, cacheReadM * 0.10);
      }
      stdInM = Math.max(0, uncachedM - cacheWriteM);
    }

    const standardInCost = stdInM * inRate;
    const cacheReadCost = cacheReadM * (applyCache ? model.cache_read_per_1m : 0);
    const cacheWriteCost = cacheWriteM * (model.cache_write_per_1m || 0);
    const outputCost = outputM * outRate;
    const total = standardInCost + cacheReadCost + cacheWriteCost + outputCost;

    return {
      useBatch,
      applyCache,
      stdInM,
      cacheReadM,
      cacheWriteM,
      standardInCost,
      cacheReadCost,
      cacheWriteCost,
      outputCost,
      total,
    };
  }

  function computeMonthlyCost(model) {
    return computeMonthlyBreakdown(model).total;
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
    const themeBtn = document.getElementById("theme-toggle");
    const themeLabel = theme === "dark" ? t("light_mode") : t("dark_mode");
    themeBtn.textContent = theme === "dark" ? "☀" : "☾";
    themeBtn.setAttribute("aria-label", themeLabel);
    themeBtn.setAttribute("title", themeLabel);

    document.getElementById("lang-en").classList.toggle("active", state.lang === "en");
    document.getElementById("lang-es").classList.toggle("active", state.lang === "es");
  }

  function initTheme() {
    const saved = safeStorageGet("ai-radar-suite-theme") || safeStorageGet("lpr-theme") || "dark";
    document.documentElement.setAttribute("data-theme", saved);
    const btn = document.getElementById("theme-toggle");
    btn.addEventListener("click", () => {
      const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      safeStorageSet("ai-radar-suite-theme", next);
      safeStorageSet("lpr-theme", next);
      const label = next === "dark" ? t("light_mode") : t("dark_mode");
      btn.textContent = next === "dark" ? "☀" : "☾";
      btn.setAttribute("aria-label", label);
      btn.setAttribute("title", label);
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
    state.lang = safeStorageGet("ai-radar-suite-lang") || safeStorageGet("lpr-lang") || "en";
    applyStaticI18n();
    document.querySelectorAll(".lang-seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextLang = btn.dataset.lang;
        if (!nextLang || nextLang === state.lang) return;
        state.lang = nextLang;
        safeStorageSet("ai-radar-suite-lang", state.lang);
        safeStorageSet("lpr-lang", state.lang);
        applyStaticI18n();
        if (state.latest) {
          renderFxBanner();
          updateTierButtonLabels();
          populateBaselineOptions();
          renderKPIs();
          renderChangelog();
          renderTierChart();
          updateWatchlistBtn();
          updateFiltersToggleBtn();
          syncPriceRangeUI();
          renderColumnsPopover();
          renderTable(false);
        }
      });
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
      fetch("./data/latest.json").then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status} loading latest.json`);
        return r.json();
      }),
      fetch("./data/changelog.json").then((r) => (r.ok ? r.json() : [])).catch(() => []),
      fetch("./data/history.json").then((r) => (r.ok ? r.json() : [])).catch(() => []),
    ]);
    state.latest = latest;
    state.changelog = changelog;
    state.history = history;
  }

  function renderKPIs() {
    const s = state.latest.summary;
    const statusText = document.querySelector("#last-updated-badge .status-text");
    if (statusText) {
      statusText.textContent = `${t("updated")} ${s.date}`;
    }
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
    let paidModels = state.latest.models.filter((m) => m.blended_per_1m > 0);
    if (state.compatOnly) {
      paidModels = paidModels.filter((m) => isCompatibleWithPreset(m, state.activePreset));
    }
    if (state.category !== "all") {
      paidModels = paidModels.filter((m) => (m.task_category || "text") === state.category);
    }
    const bq = state.baselineQuery.trim().toLowerCase();
    if (bq) {
      paidModels = paidModels.filter(
        (m) => m.name.toLowerCase().includes(bq) || m.provider.toLowerCase().includes(bq) || m.id.toLowerCase().includes(bq)
      );
    }
    if (!paidModels.length) {
      paidModels = state.latest.models.filter((m) => m.blended_per_1m > 0);
    }

    const preferred =
      (state.activePreset === "coding" && paidModels.find((m) => m.id.includes("codex") || m.id.includes("coder"))) ||
      paidModels.find((m) => m.id === "openai/gpt-4o") ||
      paidModels.find((m) => m.id.includes("gpt-4o")) ||
      paidModels.find((m) => m.id.includes("claude")) ||
      paidModels[0];

    const prevId = state.baselineId;
    const stillValid = prevId && paidModels.some((m) => m.id === prevId);
    const currentId = stillValid ? prevId : (preferred ? preferred.id : "");
    const switched = Boolean(prevId && !stillValid && currentId);

    baseSelect.innerHTML = "";
    for (const m of paidModels) {
      const opt = document.createElement("option");
      opt.value = m.id;
      opt.textContent = `${formatModelDisplay(m)} (${fmtUsd(m.blended_per_1m)}/1M)`;
      baseSelect.appendChild(opt);
    }
    if (currentId) {
      state.baselineId = currentId;
      baseSelect.value = currentId;
    }

    const noteEl = document.getElementById("sim-compat-note");
    if (noteEl) {
      if (!state.compatOnly) {
        noteEl.textContent = "";
      } else {
        const compatCount = state.latest.models.filter((m) => isCompatibleWithPreset(m, state.activePreset)).length;
        noteEl.textContent = switched
          ? t("compat_switched", { n: fmtNum(compatCount, 0) })
          : t("compat_note", { n: fmtNum(compatCount, 0) });
      }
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

  function updateWatchlistBtn() {
    const btn = document.getElementById("btn-watchlist-filter");
    if (!btn) return;
    btn.classList.toggle("btn-watch-active", state.onlyWatchlist);
    btn.textContent = `★ ${t("btn_shortlist")} (${state.watchlist.size})`;
  }
  function isPriceRangeActive() {
    return state.priceMinIdx > 0 || state.priceMaxIdx < PRICE_STOPS.length - 1;
  }
  function fmtStopLabel(val) {
    if (!Number.isFinite(val)) return isEur() ? "∞" : "$80+";
    if (val === 0) return isEur() ? "0 €" : "$0";
    return fmtUsd(val, val < 1 ? 2 : 0);
  }
  function syncPriceRangeUI() {
    const minEl = document.getElementById("price-range-min");
    const maxEl = document.getElementById("price-range-max");
    const fill = document.getElementById("price-range-fill");
    const valEl = document.getElementById("price-range-val");
    if (!minEl || !maxEl || !fill || !valEl) return;
    const last = PRICE_STOPS.length - 1;
    minEl.value = String(state.priceMinIdx);
    maxEl.value = String(state.priceMaxIdx);
    minEl.style.zIndex = state.priceMinIdx >= last - 1 ? "4" : "3";
    maxEl.style.zIndex = state.priceMaxIdx <= 1 ? "4" : "3";
    const leftPct = (state.priceMinIdx / last) * 100;
    const rightPct = 100 - (state.priceMaxIdx / last) * 100;
    fill.style.left = `${leftPct.toFixed(1)}%`;
    fill.style.right = `${rightPct.toFixed(1)}%`;
    if (!isPriceRangeActive()) {
      valEl.textContent = t("price_range_all");
    } else {
      const lo = PRICE_STOPS[state.priceMinIdx];
      const hi = PRICE_STOPS[state.priceMaxIdx];
      const loTxt = fmtStopLabel(lo);
      const hiTxt = Number.isFinite(hi) ? fmtStopLabel(hi) : `${fmtUsd(80, 0)}+`;
      valEl.textContent = `${loTxt} – ${hiTxt}`;
    }
  }
  function providerIconHtml(provider) {
    const p = String(provider || "").toLowerCase();
    const map = [
      ["openai", "#10A37F", '<circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="8" cy="8" r="1.6" fill="currentColor"/>'],
      ["anthropic", "#D97757", '<path d="M5 12L8 4l3 8M6.1 9.5h3.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>'],
      ["google", "#3B82F6", '<path d="M8 2.5l1.6 3.9 3.9 1.6-3.9 1.6L8 13.5 6.4 9.6 2.5 8l3.9-1.6z" fill="currentColor"/>'],
      ["meta", "#0866FF", '<path d="M2.5 9.5c0-2.5 1.3-4.2 2.7-4.2 1.5 0 2.3 1.7 2.8 2.7.5-1 1.3-2.7 2.8-2.7 1.4 0 2.7 1.7 2.7 4.2 0 1.6-.9 2.3-1.9 2.3-1.2 0-2-1.1-3.6-3.6-1.6 2.5-2.4 3.6-3.6 3.6-1 0-1.9-.7-1.9-2.3z" fill="none" stroke="currentColor" stroke-width="1.5"/>'],
      ["mistral", "#F97316", '<path d="M3 4h2v2h6V4h2v8h-2V9H9v3H7V9H5v3H3z" fill="currentColor"/>'],
      ["deepseek", "#4F46E5", '<path d="M3 10.5c1.5-4 5-6 9.5-5.5-1 2-2.2 3.2-3.8 4 1.6.4 2.5 1.3 3 2.5-2.5.4-5.5-.1-8.7-1z" fill="currentColor"/>'],
      ["xai", "#1E293B", '<path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'],
      ["qwen", "#7C3AED", '<polygon points="8,2.5 13,5.5 13,10.5 8,13.5 3,10.5 3,5.5" fill="none" stroke="currentColor" stroke-width="1.6"/>'],
      ["amazon", "#EA580C", '<path d="M3 10.5c3 2 7 2 10 0M11.5 9l1.8 1.5-1.5 1.8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>'],
      ["microsoft", "#0EA5E9", '<rect x="3" y="3" width="4.2" height="4.2" fill="currentColor"/><rect x="8.8" y="3" width="4.2" height="4.2" fill="currentColor"/><rect x="3" y="8.8" width="4.2" height="4.2" fill="currentColor"/><rect x="8.8" y="8.8" width="4.2" height="4.2" fill="currentColor"/>'],
      ["cohere", "#14B8A6", '<circle cx="6.5" cy="8" r="3" fill="currentColor"/><circle cx="11" cy="8" r="2" fill="currentColor" opacity="0.65"/>'],
      ["perplexity", "#0D9488", '<path d="M8 2.5v11M3.5 5.5l9 5M12.5 5.5l-9 5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>'],
      ["nvidia", "#65A30D", '<path d="M2.5 8c1.6-2.8 3.6-4.2 5.5-4.2s3.9 1.4 5.5 4.2c-1.6 2.8-3.6 4.2-5.5 4.2S4.1 10.8 2.5 8z" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="8" cy="8" r="1.6" fill="currentColor"/>'],
      ["hugging", "#CA8A04", '<circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="6.3" cy="6.8" r="0.9" fill="currentColor"/><circle cx="9.7" cy="6.8" r="0.9" fill="currentColor"/><path d="M5.8 9.6c1.2 1.2 3.2 1.2 4.4 0" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>'],
      ["bytedance", "#0284C7", '<path d="M4 5v6M6.7 3.5v9M9.3 6v4M12 4.5v7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'],
      ["minimax", "#E11D48", '<path d="M3 11V5l2.5 4L8 5l2.5 4L13 5v6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>'],
      ["z.ai", "#475569", '<path d="M4 4.5h8L4 11.5h8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'],
    ];
    for (const [needle, bg, pathSvg] of map) {
      if (p.includes(needle)) {
        return `<span class="prov-icon" style="background:${bg}" aria-hidden="true"><svg viewBox="0 0 16 16">${pathSvg}</svg></span>`;
      }
    }
    const initials = String(provider || "?").replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase() || "?";
    const palette = ["#11425D", "#0F766E", "#4338CA", "#9A3412", "#475569", "#0E7490"];
    let h = 0;
    for (let i = 0; i < p.length; i++) h = (h * 31 + p.charCodeAt(i)) >>> 0;
    return `<span class="prov-icon" style="background:${palette[h % palette.length]}" aria-hidden="true">${escapeHtml(initials)}</span>`;
  }
  function computeColumnStats(rows) {
    const keys = ["context_length", "input_per_1m", "output_per_1m", "blended_per_1m", "monthly_cost"];
    const stats = {};
    for (const k of keys) {
      let min = Infinity;
      let max = -Infinity;
      let count = 0;
      for (const r of rows) {
        if (k === "monthly_cost" && (r.task_category === "image" || r.task_category === "audio_video")) continue;
        const v = Number(r[k]);
        if (!Number.isFinite(v) || v <= 0) continue;
        if (v < min) min = v;
        if (v > max) max = v;
        count++;
      }
      stats[k] = { min: count ? min : 0, max: count ? max : 0, hasVariance: count > 1 && (max - min) > 1e-9 };
    }
    return stats;
  }
  function heatLevel(val, stat) {
    if (val === null || val === undefined || Number.isNaN(Number(val))) return "empty";
    const v = Number(val);
    if (!stat || !stat.hasVariance || v <= 0) return 0;
    const lo = Math.log10(1 + stat.min);
    const hi = Math.log10(1 + stat.max);
    const ratio = (Math.log10(1 + v) - lo) / Math.max(1e-9, hi - lo);
    return Math.max(1, Math.min(5, 1 + Math.floor(Math.max(0, Math.min(0.9999, ratio)) * 5)));
  }
  function applyColumnVisibility() {
    const tbl = document.getElementById("models-table");
    if (!tbl) return;
    for (const col of TOGGLEABLE_COLS) {
      tbl.classList.toggle(`hide-col-${col}`, state.hiddenCols.has(col));
    }
  }
  function renderColumnsPopover() {
    const pop = document.getElementById("columns-popover");
    if (!pop) return;
    const labels = {
      provider: t("col_provider"),
      tier: t("col_tier"),
      context: t("col_context"),
      input: t("col_input"),
      output: t("col_output"),
      blended: t("col_blended"),
      monthly: t("col_monthly"),
      baseline: t("col_baseline"),
      caps: t("col_caps"),
    };
    const rows = TOGGLEABLE_COLS.map((c) => {
      const checked = !state.hiddenCols.has(c) ? " checked" : "";
      return `<label class="col-toggle-row"><input type="checkbox" data-col-toggle="${c}"${checked}><span>${escapeHtml(labels[c] || c)}</span></label>`;
    }).join("");
    pop.innerHTML = `<div class="columns-popover-title">${escapeHtml(t("cols_title"))}</div>${rows}<button type="button" class="columns-reset-btn" data-col-reset="1">${escapeHtml(t("cols_reset"))}</button>`;
  }
  function renderActiveFilterChips() {
    const wrap = document.getElementById("active-filter-chips");
    if (!wrap) return;
    const chips = [];
    if (state.onlyWatchlist) chips.push({ k: "watchlist", val: "", lbl: `★ ${t("chip_watchlist")}` });
    if (state.category !== "all") chips.push({ k: "category", val: "", lbl: `${t("chip_category")}: ${categoryLabel(state.category)}` });
    if (state.provider) chips.push({ k: "provider", val: "", lbl: `${t("chip_provider")}: ${state.provider}` });
    if (state.tier !== "all") chips.push({ k: "tier", val: "", lbl: `${t("chip_tier")}: ${tierLabel(state.tier)}` });
    if (isPriceRangeActive()) {
      const hi = PRICE_STOPS[state.priceMaxIdx];
      const hiTxt = Number.isFinite(hi) ? fmtStopLabel(hi) : `${fmtUsd(80, 0)}+`;
      chips.push({ k: "price", val: "", lbl: `${t("chip_price")}: ${fmtStopLabel(PRICE_STOPS[state.priceMinIdx])}–${hiTxt}` });
    }
    const capMap = {
      supports_vision: t("cap_vision"),
      supports_tools: t("cap_tools"),
      supports_reasoning: t("cap_reasoning"),
      supports_prompt_caching: t("cap_caching"),
      supports_batch: t("cap_batch"),
    };
    for (const c of state.caps) chips.push({ k: "cap", val: c, lbl: capMap[c] || c });
    if (state.search.trim()) chips.push({ k: "search", val: "", lbl: `${t("chip_search")}: “${state.search.trim()}”` });
    wrap.innerHTML = chips.map((ch) =>
      `<button type="button" class="filter-chip" data-chip-clear="${ch.k}" data-chip-val="${escapeHtml(ch.val)}">${escapeHtml(ch.lbl)} <span aria-hidden="true">×</span></button>`
    ).join("");
  }

  function updateFiltersToggleBtn() {
    const btn = document.getElementById("btn-toggle-filters");
    const panel = document.getElementById("filters-secondary");
    if (!btn || !panel) return;
    const activeCount = (state.tier !== "all" ? 1 : 0) + state.caps.size + (isPriceRangeActive() ? 1 : 0);
    panel.classList.toggle("open", state.filtersOpen);
    btn.setAttribute("aria-expanded", String(state.filtersOpen));
    btn.textContent = `${t("btn_filters")}${activeCount > 0 ? ` (${activeCount})` : ""} ${state.filtersOpen ? "▴" : "▾"}`;
  }
  function toggleWatchlist(modelId) {
    if (!modelId) return;
    if (state.watchlist.has(modelId)) state.watchlist.delete(modelId);
    else state.watchlist.add(modelId);
    if (state.watchlist.size === 0) state.onlyWatchlist = false;
    saveJsonSet(WATCHLIST_KEY, state.watchlist);
    updateWatchlistBtn();
    syncDrawerStarBtn();
    renderTable(false);
  }
  function syncDrawerStarBtn() {
    const btn = document.getElementById("drawer-star-btn");
    if (!btn || !state.modalModel) return;
    const on = state.watchlist.has(state.modalModel.id);
    btn.classList.toggle("btn-watch-active", on);
    btn.textContent = on ? t("shortlist_saved") : t("shortlist_add");
  }
  async function copyTextResilient(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await Promise.race([
          navigator.clipboard.writeText(text),
          new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 1200)),
        ]);
        return true;
      } catch (_) {}
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-9999px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return Boolean(ok);
    } catch (_) {
      return false;
    }
  }
  function buildShortlistMarkdown() {
    const models = (state.latest?.models || []).filter((m) => state.watchlist.has(m.id) || Boolean((state.notes[m.id] || "").trim()));
    const dateStr = state.latest?.summary?.date || new Date().toISOString().slice(0, 10);
    if (!models.length) return `# LLM Pricing Radar — Shortlist (${dateStr})\n\nNo shortlisted models or notes yet.\n`;
    const baseModel = state.latest?.models?.find((m) => m.id === state.baselineId);
    const baseCost = baseModel ? computeMonthlyCost(baseModel) : 0;
    const lines = [`# LLM Pricing Radar — Shortlist & Notes (${dateStr})`, "", `- Scenario: ${state.sim.inputM}M in / ${state.sim.outputM}M out / ${state.sim.cachePct}% cache / Batch: ${state.sim.batch ? "on" : "off"}`, `- Total models: **${models.length}**`, ""];
    for (const m of models) {
      const isMedia = m.task_category === "image" || m.task_category === "audio_video";
      const mc = isMedia ? "—" : fmtMonthly(computeMonthlyCost(m));
      const delta = (!isMedia && baseCost > 0) ? `${(((computeMonthlyCost(m) - baseCost) / baseCost) * 100).toFixed(1)}% vs baseline` : "—";
      const note = (state.notes[m.id] || "").trim();
      lines.push(`## ${state.watchlist.has(m.id) ? "★ " : ""}${m.name} (\`${m.id}\`)`);
      lines.push(`- **Provider:** ${m.provider} · **Tier:** ${tierLabel(m.tier)} · **Context:** ${fmtCtx(m.context_length)}`);
      lines.push(`- **Blended / 1M:** ${fmtUsd(m.blended_per_1m, 3)} · **Est. Monthly:** ${mc} (${delta})`);
      if (note) lines.push(`- **My Note:** ${note}`);
      lines.push("");
    }
    return lines.join("\n");
  }
  function stepDrawer(delta) {
    if (!state.modalModel || !state.lastSortedRows.length) return;
    const idx = state.lastSortedRows.findIndex((m) => m.id === state.modalModel.id);
    const nextIdx = idx + delta;
    if (idx >= 0 && nextIdx >= 0 && nextIdx < state.lastSortedRows.length) {
      openModal(state.lastSortedRows[nextIdx]);
    }
  }

  function getFilteredModels() {
    const q = state.search.trim().toLowerCase();
    const minP = PRICE_STOPS[state.priceMinIdx];
    const maxP = PRICE_STOPS[state.priceMaxIdx];
    const checkPrice = isPriceRangeActive();
    return state.latest.models.filter((m) => {
      if (state.onlyWatchlist && !state.watchlist.has(m.id)) return false;
      if (q && !m.name.toLowerCase().includes(q) && !m.id.toLowerCase().includes(q) && !m.provider.toLowerCase().includes(q)) {
        return false;
      }
      if (state.provider && m.provider !== state.provider) return false;
      if (state.tier !== "all" && m.tier !== state.tier) return false;
      if (state.category !== "all" && (m.task_category || "text") !== state.category) return false;
      if (state.compatOnly && !isCompatibleWithPreset(m, state.activePreset)) return false;
      if (checkPrice) {
        const bp = Number(m.blended_per_1m || 0);
        if (bp < minP || bp > maxP) return false;
      }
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
      document.getElementById("sim-sum-baseline-name").textContent = formatModelDisplay(baselineModel);
    } else {
      document.getElementById("sim-sum-baseline-cost").textContent = "—";
      document.getElementById("sim-sum-baseline-name").textContent = "—";
    }

    const paidRows = filteredRows.filter((r) => r.blended_per_1m > 0);
    if (paidRows.length) {
      const cheapest = paidRows.reduce((best, cur) => (cur.monthly_cost < best.monthly_cost ? cur : best), paidRows[0]);
      state.cheapestPaidModel = cheapest;
      document.getElementById("sim-sum-cheapest-cost").textContent = t("sum_per_month", { cost: fmtMonthly(cheapest.monthly_cost) });
      document.getElementById("sim-sum-cheapest-name").textContent = `${formatModelDisplay(cheapest)} · ${t("sum_cost_disclaimer")}`;

      if (baselineCost > 0 && cheapest.monthly_cost < baselineCost) {
        const annualSave = (baselineCost - cheapest.monthly_cost) * 12;
        const rawPct = ((baselineCost - cheapest.monthly_cost) / baselineCost) * 100;
        const clampedPct = cheapest.monthly_cost > 0 ? Math.min(99.9, rawPct) : 100;
        const barPct = Math.max(4, Math.min(100, Math.round(clampedPct)));
        document.getElementById("sim-sum-savings-annual").textContent = t("sum_per_year", { cost: fmtMonthly(annualSave) });
        document.getElementById("sim-sum-savings-pct").textContent = t("sum_vs_baseline", {
          pct: fmtNum(clampedPct, 1),
          inM: state.sim.inputM,
          outM: state.sim.outputM,
          cache: state.sim.cachePct,
        });
        document.getElementById("sim-bar-cheapest").style.width = `${barPct}%`;
      } else {
        document.getElementById("sim-sum-savings-annual").textContent = fmtMonthly(0);
        document.getElementById("sim-sum-savings-pct").textContent = t("sum_none_cheaper");
        document.getElementById("sim-bar-cheapest").style.width = "0%";
      }
    } else {
      state.cheapestPaidModel = null;
      document.getElementById("sim-sum-cheapest-cost").textContent = "—";
      document.getElementById("sim-sum-cheapest-name").textContent = t("sum_no_match");
      document.getElementById("sim-sum-savings-annual").textContent = "—";
      document.getElementById("sim-sum-savings-pct").textContent = "—";
      document.getElementById("sim-bar-cheapest").style.width = "0%";
    }
  }


  function normCrossKey(rawId) {
    return String(rawId || "")
      .trim()
      .toLowerCase()
      .replace(/:(free|beta|extended|thinking|batch)$/, "")
      .replace(/^(openai|anthropic|google|gemini|meta-llama|meta|mistralai|mistral|deepseek|qwen|cohere|x-ai|amazon|bedrock\/anthropic\.|bedrock\/|azure_ai\/|azure\/|vertex_ai\/|openrouter\/)\/?/, "")
      .replace(/@default$/, "")
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }

  function mapStatusSlug(providerSlug) {
    const p = String(providerSlug || "").toLowerCase();
    if (p.includes("openai")) return "openai";
    if (p.includes("anthropic")) return "anthropic";
    if (p.includes("google") || p.includes("gemini")) return "google-cloud";
    if (p.includes("amazon") || p.includes("bedrock")) return "aws-bedrock";
    if (p.includes("azure") || p.includes("microsoft")) return "azure";
    if (p.includes("groq")) return "groq";
    if (p.includes("hugging")) return "huggingface";
    if (p.includes("perplexity")) return "perplexity";
    return "";
  }

  function getCrossDeprAlert(model) {
    if (!state.crossDepr) return null;
    const exact = state.crossDepr.get(String(model.id || "").toLowerCase());
    if (exact) return exact;
    return state.crossDepr.get(normCrossKey(model.id)) || null;
  }

  function getCrossStatus(model) {
    if (!state.crossStatus) return null;
    const slug = mapStatusSlug(model.provider_slug || model.provider);
    return slug ? (state.crossStatus.get(slug) || null) : null;
  }

  async function loadCrossRadarData() {
    if (!/^https?:$/.test(window.location.protocol)) return;
    const fetchSafe = async (u) => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      try {
        const r = await fetch(u, { signal: ctrl.signal });
        return r.ok ? await r.json() : null;
      } catch (_e) {
        return null;
      } finally {
        clearTimeout(timer);
      }
    };

    const [deprData, statusData] = await Promise.all([
      fetchSafe("/ai-deprecation-radar/data/latest.json"),
      fetchSafe("/ai-status-radar/data/latest.json"),
    ]);

    let updated = false;
    if (deprData && Array.isArray(deprData.models)) {
      const map = new Map();
      const rank = { critical: 0, soon: 1, retired: 2, planned: 3 };
      for (const dm of deprData.models) {
        if (!["critical", "soon", "retired"].includes(dm.urgency)) continue;
        const keys = [
          String(dm.id || "").toLowerCase(),
          normCrossKey(dm.id),
          normCrossKey(dm.canonical_family),
        ].filter(Boolean);
        for (const k of keys) {
          const prev = map.get(k);
          if (
            !prev ||
            (rank[dm.urgency] ?? 9) < (rank[prev.urgency] ?? 9) ||
            ((rank[dm.urgency] ?? 9) === (rank[prev.urgency] ?? 9) && dm.days_remaining < prev.days_remaining)
          ) {
            map.set(k, dm);
          }
        }
      }
      state.crossDepr = map;
      updated = true;
    }

    if (statusData && Array.isArray(statusData.providers)) {
      const smap = new Map();
      for (const prov of statusData.providers) {
        if (prov.slug) smap.set(String(prov.slug).toLowerCase(), prov);
      }
      state.crossStatus = smap;
      updated = true;
    }

    if (updated) {
      renderTable(false);
    }
  }

  function buildRowHtml(m, options = {}) {
    const { isPinnedCheapest = false, isBaseline = false, stats = null } = options;
    const isMediaModel = m.task_category === "image" || m.task_category === "audio_video";
    const tierBadgeClass =
      m.tier === "free" ? "badge-green" :
      m.tier === "budget" ? "badge-accent" :
      m.tier === "mid" ? "badge-amber" : "badge-red";

    let deltaHtml = "<span class='badge badge-muted'>—</span>";
    if (!isMediaModel && m.vs_baseline !== null) {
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

    const capDefs = [
      ["supports_vision", "cap_vision", "👁"],
      ["supports_tools", "cap_tools", "🔧"],
      ["supports_reasoning", "cap_reasoning", "🧠"],
      ["supports_prompt_caching", "cap_caching", "⚡"],
      ["supports_batch", "cap_batch", "📦"],
    ];
    const caps = capDefs
      .filter(([key]) => Boolean(m[key]))
      .map(([key, labelKey, icon]) => {
        const activeCls = state.caps.has(key) ? " cell-filter-active" : "";
        const lbl = escapeHtml(t(labelKey));
        return `<button type="button" class="cap-tag cell-filter-btn${activeCls}" data-filter-type="cap" data-filter-val="${key}" data-tip="${lbl} · ${escapeHtml(t("click_to_filter"))}" aria-label="${lbl}">${icon}</button>`;
      });

    const rowClass = isPinnedCheapest
      ? ' class="cheapest-row"'
      : isBaseline
        ? ' class="baseline-row"'
        : "";

    const pinnedTag = isPinnedCheapest
      ? `<span class="badge badge-green pinned-tag">${escapeHtml(t("badge_cheapest"))}</span>`
      : "";

    const ctxPct = m.context_length
      ? Math.max(8, Math.min(100, Math.round((Math.log10(Math.max(4096, m.context_length)) - 3.6) / 2.7 * 100)))
      : 0;

    const ctxLvl = heatLevel(m.context_length, stats?.context_length);
    const inLvl = heatLevel(m.input_per_1m, stats?.input_per_1m);
    const outLvl = heatLevel(m.output_per_1m, stats?.output_per_1m);
    const blendLvl = heatLevel(m.blended_per_1m, stats?.blended_per_1m);
    const moLvl = isMediaModel ? "empty" : heatLevel(m.monthly_cost, stats?.monthly_cost);
    const hmCls = (lvl) => (lvl === "empty" ? "hm-pill hm-empty" : `hm-pill hm-lvl-${lvl}`);

    const deprAlert = getCrossDeprAlert(m);
    let deprTag = "";
    if (deprAlert) {
      if (deprAlert.urgency === "retired") {
        deprTag = `<span class="cross-pill cross-pill-err" title="${escapeHtml("Retired " + deprAlert.shutdown_date)}">${state.lang === "es" ? "Retirado" : "Retired"}</span>`;
      } else {
        const cls = deprAlert.urgency === "critical" ? "cross-pill-err" : "cross-pill-warn";
        deprTag = `<span class="cross-pill ${cls}" title="${escapeHtml("Sunset " + deprAlert.shutdown_date + " · " + deprAlert.platform)}">⏳ ${escapeHtml(String(deprAlert.days_remaining))}d</span>`;
      }
    }
    const provStatus = getCrossStatus(m);
    let statusDot = "";
    if (provStatus && provStatus.status && provStatus.status !== "operational" && provStatus.status !== "unknown") {
      const scls = provStatus.status === "major_outage" ? "pulse-err" : "pulse-warn";
      statusDot = `<span class="cross-status-dot ${scls}" title="${escapeHtml(provStatus.name + ": " + (provStatus.status_description || provStatus.status))}"></span>`;
    }

    const provActiveCls = state.provider === m.provider ? " cell-filter-active" : "";
    const tierActiveCls = state.tier === m.tier ? " cell-filter-active" : "";
    const filterTip = escapeHtml(t("click_to_filter"));

    return `
      <tr${rowClass} data-model-id="${escapeHtml(m.id)}" tabindex="0">
        <td data-col="model" class="model-name-cell" title="${escapeHtml(m.id)}"><button type="button" class="row-star-btn${state.watchlist.has(m.id) ? " is-starred" : ""}" data-star-id="${escapeHtml(m.id)}" aria-label="Toggle shortlist">${state.watchlist.has(m.id) ? "★" : "☆"}</button>${escapeHtml(m.name)}${pinnedTag}${deprTag}${statusDot}${(state.notes[m.id] || "").trim() ? '<span class="row-note-dot" title="Has personal note">✎</span>' : ""}</td>
        <td data-col="provider"><button type="button" class="cell-filter-btn${provActiveCls}" data-filter-type="provider" data-filter-val="${escapeHtml(m.provider)}" title="${filterTip}">${providerIconHtml(m.provider)}<span>${escapeHtml(m.provider)}</span></button></td>
        <td data-col="tier"><button type="button" class="cell-filter-btn${tierActiveCls}" data-filter-type="tier" data-filter-val="${escapeHtml(m.tier)}" title="${filterTip}"><span class="badge ${tierBadgeClass}">${escapeHtml(tierLabel(m.tier))}</span></button></td>
        <td data-col="context" class="num"><span class="${hmCls(ctxLvl)} hm-ctx"><span>${fmtCtx(m.context_length)}</span><span class="ctx-bar-track" aria-hidden="true"><span class="ctx-bar-fill" style="width:${ctxPct}%"></span></span></span></td>
        <td data-col="input" class="num"><span class="${hmCls(inLvl)}">${fmtUsd(m.input_per_1m, 3)}</span></td>
        <td data-col="output" class="num"><span class="${hmCls(outLvl)}">${fmtUsd(m.output_per_1m, 3)}</span></td>
        <td data-col="blended" class="num"><span class="${hmCls(blendLvl)}"><strong>${fmtUsd(m.blended_per_1m, 3)}</strong></span></td>
        <td data-col="monthly" class="num col-sim-highlight"><span class="${hmCls(moLvl)}"><strong>${isMediaModel ? "—" : fmtMonthly(m.monthly_cost)}</strong></span></td>
        <td data-col="baseline" class="num col-sim-highlight">${deltaHtml}</td>
        <td data-col="caps" class="caps-cell"><div class="caps-cell-inner"><div class="cap-tags">${caps.join("")}</div><span class="row-arrow" aria-hidden="true">→</span></div></td>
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
        const rawDelta = ((monthlyCost - baselineCost) / baselineCost) * 100;
        vsBaseline = monthlyCost > 0 ? Math.max(-99.9, rawDelta) : rawDelta;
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

    state.lastSortedRows = rows;
    document.getElementById("results-count").textContent = t("models_count", { n: fmtNum(rows.length, 0) });
    updateWatchlistBtn();
    updateFiltersToggleBtn();
    renderActiveFilterChips();
    applyColumnVisibility();

    const hasFilters = Boolean(
      state.onlyWatchlist || state.search.trim() || state.provider || state.tier !== "all" || state.category !== "all" || state.caps.size > 0 || isPriceRangeActive()
    );
    const clearBtn = document.getElementById("clear-filters-btn");
    if (clearBtn) clearBtn.hidden = !hasFilters;

    const simCard = document.querySelector(".simulator-card");
    const mediaMode = isMediaCategory();
    if (simCard) simCard.classList.toggle("is-media-mode", mediaMode);

    if (!rows.length) {
      tbody.innerHTML = `
        <tr class="empty-row">
          <td colspan="10" class="empty-state-cell">
            <p>${escapeHtml(t("empty_table_msg"))}</p>
            <button type="button" class="btn btn-secondary btn-sm empty-clear-btn">${escapeHtml(t("clear_filters"))}</button>
          </td>
        </tr>
      `;
    } else {
      const colStats = computeColumnStats(rows);
      let pinnedHtml = "";
      const pinnedIds = new Set();
      if (!mediaMode) {
        if (baselineModel) {
          const pinnedBaseline = { ...baselineModel, monthly_cost: baselineCost, vs_baseline: 0 };
          pinnedHtml += buildRowHtml(pinnedBaseline, { isBaseline: true, stats: colStats });
          pinnedIds.add(baselineModel.id);
        }
        if (state.cheapestPaidModel && !pinnedIds.has(state.cheapestPaidModel.id)) {
          pinnedHtml += buildRowHtml(state.cheapestPaidModel, { isPinnedCheapest: true, stats: colStats });
          pinnedIds.add(state.cheapestPaidModel.id);
        }
      }

      const bodyRows = rows.filter((r) => !pinnedIds.has(r.id));
      tbody.innerHTML =
        pinnedHtml +
        bodyRows
          .map((m) => buildRowHtml(m, { stats: colStats }))
          .join("");
    }

    if (flashSim) {
      tbody.classList.remove("sim-flash");
      void tbody.offsetWidth;
      tbody.classList.add("sim-flash");
    }

    renderScatterChart(rows);
  }

  function getChartDeps() {
    return {
      state,
      t,
      tierLabel,
      fmtUsd,
      fmtCtx,
      fmtNum,
      isEur,
      convertCurrency,
      escapeHtml,
      openModal,
      TIER_COLORS,
    };
  }

  function renderScatterChart(models) {
    if (window.LPR_CHARTS?.renderScatterChart) {
      window.LPR_CHARTS.renderScatterChart(models, getChartDeps());
    }
  }

  function renderTierChart() {
    if (window.LPR_CHARTS?.renderTierChart) {
      window.LPR_CHARTS.renderTierChart(getChartDeps());
    }
  }

  function closeModelModal() {
    const modal = document.getElementById("model-modal");
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === "function") {
      lastFocusedBeforeModal.focus();
    }
    lastFocusedBeforeModal = null;
  }

  function openModal(model) {
    lastFocusedBeforeModal = document.activeElement;
    state.modalModel = model;
    const isMediaModel = model.task_category === "image" || model.task_category === "audio_video";
    document.getElementById("modal-provider").textContent = model.provider;
    document.getElementById("modal-title").textContent = model.name;
    document.getElementById("modal-id").textContent = model.id;

    const setBaseBtn = document.getElementById("modal-set-baseline");
    if (setBaseBtn) {
      const canBeBaseline = model.blended_per_1m > 0 && !isMediaModel;
      setBaseBtn.hidden = !canBeBaseline;
    }

    const items = [
      [t("modal_tier"), tierLabel(model.tier)],
      [t("modal_category"), categoryLabel(model.task_category)],
      [t("modal_modality"), String(model.modality || "text->text").replaceAll("->", " → ").replaceAll("+", " + ")],
      [t("modal_ctx"), fmtCtx(model.context_length)],
      [t("modal_max_out"), model.max_output_tokens ? fmtCtx(model.max_output_tokens) : "—"],
      [t("modal_in"), fmtUsd(model.input_per_1m, 4)],
      [t("modal_out"), fmtUsd(model.output_per_1m, 4)],
      [t("modal_blend"), fmtUsd(model.blended_per_1m, 4)],
      [t("modal_cache"), model.cache_read_per_1m !== null ? fmtUsd(model.cache_read_per_1m, 4) : t("not_supported")],
      [t("modal_batch"), model.supports_batch ? `${fmtUsd(model.batch_input_per_1m, 3)} / ${fmtUsd(model.batch_output_per_1m, 3)}` : t("not_supported")],
      [t("modal_monthly"), isMediaModel ? "—" : fmtMonthly(computeMonthlyCost(model))],
      [t("modal_depr"), model.deprecation_date || t("active")],
    ];
    if (isEur()) {
      items.push([t("modal_fx"), formatFxRateText()]);
    }

    document.getElementById("modal-body").innerHTML = items
      .map(([label, val]) => `<div class="detail-item"><span>${escapeHtml(label)}</span><strong>${escapeHtml(val)}</strong></div>`)
      .join("");

    const auditEl = document.getElementById("modal-audit");
    if (auditEl) {
      const srcs = model.pricing_sources || { base: "OpenRouter" };
      const reqTxt = state.sim.reqSize > 0 ? fmtCtx(state.sim.reqSize) : t("req_size_any");
      const eligText = state.compatOnly
        ? t("audit_elig_compat", { preset: state.activePreset, cat: categoryLabel(model.task_category), ctx: fmtCtx(model.context_length), req: reqTxt })
        : t("audit_elig_all", { cat: categoryLabel(model.task_category), ctx: fmtCtx(model.context_length) });

      let breakdownSectionHtml;
      if (isMediaModel) {
        breakdownSectionHtml = `
          <div class="audit-section">
            <h3>${escapeHtml(t("audit_breakdown_title"))}</h3>
            <p class="audit-meta">${escapeHtml(t("modal_media_note"))}</p>
          </div>
        `;
      } else {
        const b = computeMonthlyBreakdown(model);
        const notes = [];
        if (b.useBatch && b.applyCache) notes.push(t("audit_batch_cache_note"));
        else if (b.useBatch && state.sim.cachePct > 0) notes.push(t("audit_batch_only_note"));
        if (b.cacheWriteM > 0) notes.push(t("audit_cache_write_note"));

        breakdownSectionHtml = `
          <div class="audit-section">
            <h3>${escapeHtml(t("audit_breakdown_title"))}</h3>
            <div class="audit-row"><span>${escapeHtml(t("audit_std_in"))} (${fmtNum(b.stdInM, 1)}M)</span><span class="mono">${fmtMonthly(b.standardInCost)}</span></div>
            <div class="audit-row"><span>${escapeHtml(t("audit_cache_read"))} (${fmtNum(b.cacheReadM, 1)}M)</span><span class="mono">${fmtMonthly(b.cacheReadCost)}</span></div>
            <div class="audit-row"><span>${escapeHtml(t("audit_cache_write"))} (${fmtNum(b.cacheWriteM, 1)}M)</span><span class="mono">${fmtMonthly(b.cacheWriteCost)}</span></div>
            <div class="audit-row"><span>${escapeHtml(t("audit_output"))} (${fmtNum(state.sim.outputM, 0)}M)</span><span class="mono">${fmtMonthly(b.outputCost)}</span></div>
            <div class="audit-row audit-total"><span>${escapeHtml(t("audit_total"))}</span><span class="mono">${fmtMonthly(b.total)}</span></div>
            ${notes.length ? `<p class="audit-meta">${escapeHtml(notes.join(" "))}</p>` : ""}
          </div>
        `;
      }

      const sourceUrl = model.source_url || `https://openrouter.ai/${model.id}`;
      auditEl.innerHTML = `
        ${breakdownSectionHtml}
        <div class="audit-section">
          <h3>${escapeHtml(t("audit_sources_title"))}</h3>
          <div class="audit-row"><span>${escapeHtml(t("audit_base_source"))}</span><span class="mono">${escapeHtml(srcs.base || "OpenRouter")}</span></div>
          <div class="audit-row"><span>${escapeHtml(t("audit_cache_source"))}</span><span class="mono">${escapeHtml((srcs.cache_read || "—") + " / " + (srcs.cache_write || "—"))}</span></div>
          <div class="audit-row"><span>${escapeHtml(t("audit_batch_source"))}</span><span class="mono">${escapeHtml(srcs.batch || "—")}</span></div>
          <a href="${escapeHtml(sourceUrl)}" target="_blank" rel="noopener noreferrer" class="audit-source-link">${escapeHtml(t("audit_openrouter_link"))}</a>
        </div>
        <div class="audit-section">
          <h3>${escapeHtml(t("audit_eligibility_title"))}</h3>
          <p class="audit-meta">${escapeHtml(eligText)}</p>
        </div>
        ${(() => {
          const dAlert = getCrossDeprAlert(model);
          const pStat = getCrossStatus(model);
          if (!dAlert && !pStat) return "";
          const parts = [];
          if (pStat) {
            const dotCls = pStat.status === "major_outage" ? "pulse-err" : (pStat.status === "operational" ? "pulse-ok" : "pulse-warn");
            const stLbl = pStat.status_description || pStat.status;
            parts.push(`<div><span class="pulse-dot ${dotCls}" style="margin-left:0;margin-right:6px;"></span><strong>${escapeHtml(pStat.name)}:</strong> ${escapeHtml(stLbl)} · ${escapeHtml(String(pStat.uptime_30d_pct))}% 30d uptime — <a href="https://jdombriz.github.io/ai-status-radar/" target="_blank" rel="noopener noreferrer">Status Radar ↗</a></div>`);
          }
          if (dAlert) {
            const msg = dAlert.urgency === "retired"
              ? (state.lang === "es" ? `Retirado el ${dAlert.shutdown_date}` : `Retired on ${dAlert.shutdown_date}`)
              : (state.lang === "es" ? `Retirada prevista el ${dAlert.shutdown_date} (${dAlert.days_remaining}d · ${dAlert.platform})` : `Sunset scheduled ${dAlert.shutdown_date} (${dAlert.days_remaining}d · ${dAlert.platform})`);
            parts.push(`<div><strong>${state.lang === "es" ? "Alerta de ciclo de vida:" : "Lifecycle alert:"}</strong> ${escapeHtml(msg)} · ${state.lang === "es" ? "Reemplazo:" : "Replacement:"} <code>${escapeHtml(dAlert.replacement_model)}</code> — <a href="https://jdombriz.github.io/ai-deprecation-radar/" target="_blank" rel="noopener noreferrer">Deprecation Radar ↗</a></div>`);
          }
          return `<div class="audit-section"><h3>${state.lang === "es" ? "Inteligencia Cruzada (AI Radar Suite)" : "Cross-Radar Intelligence"}</h3><div class="cross-alert-box">${parts.join("")}</div></div>`;
        })()}
      `;
    }

    const pos = state.lastSortedRows.findIndex((x) => x.id === model.id);
    const posEl = document.getElementById("drawer-pos");
    if (posEl) posEl.textContent = pos >= 0 ? `${pos + 1} / ${state.lastSortedRows.length}` : "—";
    const prevBtn = document.getElementById("drawer-prev");
    const nextBtn = document.getElementById("drawer-next");
    if (prevBtn) prevBtn.disabled = pos <= 0;
    if (nextBtn) nextBtn.disabled = pos < 0 || pos >= state.lastSortedRows.length - 1;
    syncDrawerStarBtn();
    const noteEl = document.getElementById("drawer-note");
    if (noteEl) noteEl.value = state.notes[model.id] || "";
    document.getElementById("model-modal").hidden = false;
    document.getElementById("modal-close")?.focus();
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

    const updateSliderTracks = () => {
      ["sim-input-m", "sim-output-m", "sim-cache-pct"].forEach((id) => {
        const el = document.getElementById(id);
        if (!el) return;
        const min = Number(el.min || 0);
        const max = Number(el.max || 100);
        const pct = ((Number(el.value) - min) / (max - min)) * 100;
        el.style.setProperty("--pct", `${pct.toFixed(1)}%`);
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
      const reqEl = document.getElementById("sim-req-size");
      if (reqEl) reqEl.value = String(state.sim.reqSize || 0);
      updateSliderTracks();
      renderTable(true);
    };
    updateSliderTracks();

    document.querySelectorAll(".preset-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".preset-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.activePreset = btn.dataset.preset;
        state.sim = { ...PRESETS[state.activePreset] };
        if (isMediaCategory()) {
          state.category = "all";
          document.querySelectorAll(".cat-btn").forEach((b) => b.classList.toggle("active", b.dataset.cat === "all"));
          state.compatOnly = true;
          document.getElementById("sim-compat-toggle").checked = true;
        }
        populateBaselineOptions();
        syncSimUI();
      });
    });

    document.getElementById("sim-compat-toggle").addEventListener("change", (e) => {
      state.compatOnly = e.target.checked;
      populateBaselineOptions();
      renderTable(true);
    });
    document.getElementById("sim-req-size").addEventListener("change", (e) => {
      state.sim.reqSize = Number(e.target.value);
      populateBaselineOptions();
      renderTable(true);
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
    document.getElementById("sim-baseline-search").addEventListener("input", (e) => {
      state.baselineQuery = e.target.value;
      populateBaselineOptions();
      renderTable(true);
    });
    document.getElementById("sim-baseline-search").addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        const sel = document.getElementById("sim-baseline");
        if (sel && sel.options.length > 0) {
          sel.selectedIndex = 0;
          state.baselineId = sel.value;
          renderTable(true);
        }
      }
    });
    document.getElementById("sim-baseline").addEventListener("change", (e) => {
      state.baselineId = e.target.value;
      renderTable(true);
    });

    document.getElementById("share-scenario-btn").addEventListener("click", async () => {
      const shareUrl = buildShareUrl();
      try {
        window.history.replaceState(null, "", shareUrl);
      } catch (_) {}
      let copied = false;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(shareUrl);
          copied = true;
        }
      } catch (_) {}
      const labelSpan = document.querySelector("#share-scenario-btn [data-i18n]");
      if (labelSpan) {
        labelSpan.textContent = copied ? t("share_copied") : t("share_url_updated");
        setTimeout(() => {
          labelSpan.textContent = t("share_scenario");
        }, 1800);
      }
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

    document.querySelectorAll(".cat-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".cat-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.category = btn.dataset.cat;
        if ((state.category === "image" || state.category === "audio_video") && state.compatOnly) {
          state.compatOnly = false;
          document.getElementById("sim-compat-toggle").checked = false;
        }
        populateBaselineOptions();
        renderTable(false);
      });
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

    const resetFilters = () => {
      state.search = "";
      state.provider = "";
      state.tier = "all";
      state.category = "all";
      state.caps.clear();
      state.priceMinIdx = 0;
      state.priceMaxIdx = PRICE_STOPS.length - 1;
      state.onlyWatchlist = false;
      document.getElementById("search-input").value = "";
      document.getElementById("provider-filter").value = "";
      document.querySelectorAll(".cat-btn").forEach((b) => b.classList.toggle("active", b.dataset.cat === "all"));
      document.querySelectorAll(".tier-btn").forEach((b) => b.classList.toggle("active", b.dataset.tier === "all"));
      document.querySelectorAll(".cap-btn").forEach((b) => b.classList.remove("active"));
      syncPriceRangeUI();
      updateWatchlistBtn();
      updateFiltersToggleBtn();
      populateBaselineOptions();
      renderTable(false);
    };

    document.getElementById("clear-filters-btn").addEventListener("click", resetFilters);

    const priceMinEl = document.getElementById("price-range-min");
    const priceMaxEl = document.getElementById("price-range-max");
    if (priceMinEl && priceMaxEl) {
      priceMinEl.addEventListener("input", () => {
        const v = Number(priceMinEl.value);
        state.priceMinIdx = Math.min(v, state.priceMaxIdx);
        syncPriceRangeUI();
        renderTable(false);
      });
      priceMaxEl.addEventListener("input", () => {
        const v = Number(priceMaxEl.value);
        state.priceMaxIdx = Math.max(v, state.priceMinIdx);
        syncPriceRangeUI();
        renderTable(false);
      });
    }

    const activeChipsEl = document.getElementById("active-filter-chips");
    if (activeChipsEl) {
      activeChipsEl.addEventListener("click", (e) => {
        const chip = e.target.closest(".filter-chip[data-chip-clear]");
        if (!chip) return;
        const kind = chip.dataset.chipClear;
        const val = chip.dataset.chipVal || "";
        if (kind === "watchlist") state.onlyWatchlist = false;
        else if (kind === "category") {
          state.category = "all";
          document.querySelectorAll(".cat-btn").forEach((b) => b.classList.toggle("active", b.dataset.cat === "all"));
          populateBaselineOptions();
        } else if (kind === "provider") {
          state.provider = "";
          document.getElementById("provider-filter").value = "";
        } else if (kind === "tier") {
          state.tier = "all";
          document.querySelectorAll(".tier-btn").forEach((b) => b.classList.toggle("active", b.dataset.tier === "all"));
        } else if (kind === "price") {
          state.priceMinIdx = 0;
          state.priceMaxIdx = PRICE_STOPS.length - 1;
          syncPriceRangeUI();
        } else if (kind === "cap" && val) {
          state.caps.delete(val);
          document.querySelectorAll(`.cap-btn[data-cap="${val}"]`).forEach((b) => b.classList.remove("active"));
        } else if (kind === "search") {
          state.search = "";
          document.getElementById("search-input").value = "";
        }
        renderTable(false);
      });
    }

    const colsBtn = document.getElementById("btn-columns-toggle");
    const colsPop = document.getElementById("columns-popover");
    if (colsBtn && colsPop) {
      colsBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const open = !colsPop.hidden;
        colsPop.hidden = open;
        colsBtn.setAttribute("aria-expanded", String(!open));
      });
      colsPop.addEventListener("change", (e) => {
        const cb = e.target.closest("input[data-col-toggle]");
        if (!cb) return;
        const col = cb.dataset.colToggle;
        if (cb.checked) state.hiddenCols.delete(col);
        else state.hiddenCols.add(col);
        saveJsonSet(COLS_KEY, state.hiddenCols);
        applyColumnVisibility();
      });
      colsPop.addEventListener("click", (e) => {
        if (e.target.closest("[data-col-reset]")) {
          state.hiddenCols.clear();
          saveJsonSet(COLS_KEY, state.hiddenCols);
          renderColumnsPopover();
          applyColumnVisibility();
        }
      });
    }

    document.addEventListener("click", (e) => {
      const dd = document.getElementById("data-dropdown");
      if (dd && dd.open && !dd.contains(e.target)) {
        dd.open = false;
      }
      if (colsPop && !colsPop.hidden && colsBtn && !colsPop.contains(e.target) && !colsBtn.contains(e.target)) {
        colsPop.hidden = true;
        colsBtn.setAttribute("aria-expanded", "false");
      }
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
      const starBtn = e.target.closest(".row-star-btn");
      if (starBtn) {
        e.stopPropagation();
        toggleWatchlist(starBtn.dataset.starId);
        return;
      }
      const filterBtn = e.target.closest(".cell-filter-btn[data-filter-type]");
      if (filterBtn) {
        e.stopPropagation();
        const fType = filterBtn.dataset.filterType;
        const fVal = filterBtn.dataset.filterVal || "";
        if (fType === "provider") {
          state.provider = state.provider === fVal ? "" : fVal;
          document.getElementById("provider-filter").value = state.provider;
        } else if (fType === "tier") {
          state.tier = state.tier === fVal ? "all" : fVal;
          document.querySelectorAll(".tier-btn").forEach((b) => b.classList.toggle("active", b.dataset.tier === state.tier));
        } else if (fType === "cap" && fVal) {
          if (state.caps.has(fVal)) state.caps.delete(fVal);
          else state.caps.add(fVal);
          document.querySelectorAll(`.cap-btn[data-cap="${fVal}"]`).forEach((b) => b.classList.toggle("active", state.caps.has(fVal)));
        }
        renderTable(false);
        return;
      }
      if (e.target.closest(".empty-clear-btn")) {
        resetFilters();
        return;
      }
      const tr = e.target.closest("tr[data-model-id]");
      if (!tr) return;
      const model = state.latest.models.find((m) => m.id === tr.dataset.modelId);
      if (model) openModal(model);
    });

    document.getElementById("models-tbody").addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      if (e.target.closest("button, a")) return;
      const tr = e.target.closest("tr[data-model-id]");
      if (!tr) return;
      if (e.key === " ") e.preventDefault();
      const model = state.latest.models.find((m) => m.id === tr.dataset.modelId);
      if (model) openModal(model);
    });

    document.getElementById("modal-set-baseline").addEventListener("click", () => {
      const m = state.modalModel;
      if (!m) return;
      if (state.compatOnly && !isCompatibleWithPreset(m, state.activePreset)) {
        state.compatOnly = false;
        document.getElementById("sim-compat-toggle").checked = false;
      }
      state.baselineId = m.id;
      populateBaselineOptions();
      closeModelModal();
      renderTable(true);
    });

    const modal = document.getElementById("model-modal");
    document.getElementById("modal-close").addEventListener("click", closeModelModal);
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeModelModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !modal.hidden) closeModelModal();
    });
    document.getElementById("modal-copy-id").addEventListener("click", async () => {
      const idText = document.getElementById("modal-id").textContent;
      const ok = await copyTextResilient(idText);
      if (ok) {
        const btn = document.getElementById("modal-copy-id");
        btn.textContent = t("copied");
        setTimeout(() => { btn.textContent = t("copy_id"); }, 1400);
      }
    });

    // v3 collapsible filters, shortlist, drawer stepping, notes, scroll & keys
    document.getElementById("btn-toggle-filters").addEventListener("click", () => {
      state.filtersOpen = !state.filtersOpen;
      updateFiltersToggleBtn();
    });
    document.getElementById("btn-watchlist-filter").addEventListener("click", () => {
      state.onlyWatchlist = !state.onlyWatchlist;
      updateWatchlistBtn();
      renderTable(false);
    });
    document.getElementById("drawer-star-btn").addEventListener("click", () => {
      if (state.modalModel) toggleWatchlist(state.modalModel.id);
    });
    document.getElementById("drawer-prev").addEventListener("click", () => stepDrawer(-1));
    document.getElementById("drawer-next").addEventListener("click", () => stepDrawer(1));
    document.getElementById("drawer-note").addEventListener("input", (e) => {
      if (!state.modalModel) return;
      const v = String(e.target.value || "").trim();
      if (v) state.notes[state.modalModel.id] = v;
      else delete state.notes[state.modalModel.id];
      safeStorageSet(NOTES_KEY, JSON.stringify(state.notes));
      renderTable(false);
    });

    const wlModal = document.getElementById("modal-watchlist-export");
    const wlArea = document.getElementById("wl-export-textarea");
    const wlFb = document.getElementById("wl-export-feedback");
    const closeWl = () => { wlModal.hidden = true; };
    document.getElementById("btn-export-watchlist").addEventListener("click", () => {
      wlArea.value = buildShortlistMarkdown();
      wlFb.hidden = true;
      wlModal.hidden = false;
    });
    document.getElementById("wl-export-close").addEventListener("click", closeWl);
    document.getElementById("wl-export-close-2").addEventListener("click", closeWl);
    wlModal.addEventListener("click", (e) => { if (e.target === wlModal) closeWl(); });
    document.getElementById("wl-export-copy").addEventListener("click", async () => {
      const ok = await copyTextResilient(wlArea.value);
      wlFb.textContent = ok ? t("copied") : "Ctrl/Cmd+C";
      wlFb.hidden = false;
    });
    document.getElementById("wl-export-download").addEventListener("click", () => {
      const blob = new Blob([wlArea.value], { type: "text/markdown;charset=utf-8" });
      const u = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = u;
      a.download = `llm-pricing-shortlist-${state.latest?.summary?.date || "radar"}.md`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(u), 1000);
    });

    window.addEventListener("scroll", () => {
      const max = Math.max(1, document.documentElement.scrollHeight - document.documentElement.clientHeight);
      document.getElementById("read-progress-fill").style.width = `${Math.min(100, Math.max(0, (window.scrollY / max) * 100)).toFixed(1)}%`;
      document.getElementById("btn-back-to-top").hidden = window.scrollY < 480;
    }, { passive: true });
    document.getElementById("btn-back-to-top").addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));

    document.addEventListener("keydown", (e) => {
      const tag = document.activeElement ? document.activeElement.tagName : "";
      const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      if (e.key === "Escape") {
        closeWl();
        const colsPop = document.getElementById("columns-popover");
        if (colsPop && !colsPop.hidden) {
          colsPop.hidden = true;
          const colsBtn = document.getElementById("btn-columns-toggle");
          if (colsBtn) colsBtn.setAttribute("aria-expanded", "false");
        }
        return;
      }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!modal.hidden && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
        stepDrawer(e.key === "ArrowRight" ? 1 : -1);
      } else if (e.key === "/") {
        e.preventDefault();
        document.getElementById("search-input").focus();
      } else if (e.key === "?") {
        e.preventDefault();
        document.getElementById("guide-open-btn")?.click();
      }
    });
  }

  function buildShareUrl() {
    const url = new URL(window.location.href);
    url.search = "";
    url.searchParams.set("preset", state.activePreset);
    url.searchParams.set("in", String(state.sim.inputM));
    url.searchParams.set("out", String(state.sim.outputM));
    url.searchParams.set("cache", String(state.sim.cachePct));
    url.searchParams.set("batch", state.sim.batch ? "1" : "0");
    url.searchParams.set("req", String(state.sim.reqSize || 0));
    url.searchParams.set("compat", state.compatOnly ? "1" : "0");
    if (state.baselineId) url.searchParams.set("base", state.baselineId);
    url.searchParams.set("lang", state.lang);
    return url.toString();
  }

  function applyUrlParams() {
    const params = new URLSearchParams(window.location.search);
    if (!params.toString()) return false;

    const langParam = params.get("lang");
    if (langParam === "en" || langParam === "es") {
      state.lang = langParam;
      applyStaticI18n();
    }

    const presetParam = params.get("preset");
    if (presetParam && PRESETS[presetParam]) {
      state.activePreset = presetParam;
      state.sim = { ...PRESETS[presetParam] };
      document.querySelectorAll(".preset-btn").forEach((b) => {
        b.classList.toggle("active", b.dataset.preset === presetParam);
      });
    }

    const inNum = Number(params.get("in"));
    if (inNum >= 1 && inNum <= 500) state.sim.inputM = Math.round(inNum);
    const outNum = Number(params.get("out"));
    if (outNum >= 1 && outNum <= 200) state.sim.outputM = Math.round(outNum);
    const cacheNum = Number(params.get("cache"));
    if (params.has("cache") && cacheNum >= 0 && cacheNum <= 95) state.sim.cachePct = Math.round(cacheNum);
    if (params.has("batch")) state.sim.batch = params.get("batch") === "1";
    if (params.has("req")) {
      const reqNum = Number(params.get("req"));
      if ([0, 32000, 128000, 256000, 1000000].includes(reqNum)) state.sim.reqSize = reqNum;
    }
    if (params.has("compat")) {
      state.compatOnly = params.get("compat") === "1";
      const compatEl = document.getElementById("sim-compat-toggle");
      if (compatEl) compatEl.checked = state.compatOnly;
    }
    const qParam = params.get("q");
    if (qParam) {
      state.search = qParam;
      const si = document.getElementById("search-input");
      if (si) si.value = qParam;
    }
    const baseParam = params.get("base");
    if (baseParam && state.latest?.models?.some((m) => m.id === baseParam)) {
      state.baselineId = baseParam;
    }

    document.getElementById("sim-input-m").value = state.sim.inputM;
    document.getElementById("sim-input-m-val").textContent = state.sim.inputM + "M";
    document.getElementById("sim-output-m").value = state.sim.outputM;
    document.getElementById("sim-output-m-val").textContent = state.sim.outputM + "M";
    document.getElementById("sim-cache-pct").value = state.sim.cachePct;
    document.getElementById("sim-cache-pct-val").textContent = state.sim.cachePct + "%";
    document.getElementById("sim-batch-toggle").checked = state.sim.batch;
    const reqEl = document.getElementById("sim-req-size");
    if (reqEl) reqEl.value = String(state.sim.reqSize || 0);

    return Boolean(presetParam || baseParam);
  }

  function initBriefing(skipAutoOpen = false) {
    const modal = document.getElementById("briefing-modal");
    const dontShow = document.getElementById("briefing-dont-show");
    const openBtn = document.getElementById("guide-open-btn");
    const closeBtn = document.getElementById("briefing-close");
    const startBtn = document.getElementById("briefing-start");
    if (!modal || !dontShow) return;

    const persistPref = () => {
      if (dontShow.checked) {
        safeStorageSet("lpr-hide-briefing", "1");
      } else {
        safeStorageRemove("lpr-hide-briefing");
      }
    };

    let lastFocusedBeforeBriefing = null;

    const openBriefing = () => {
      lastFocusedBeforeBriefing = document.activeElement;
      dontShow.checked = safeStorageGet("lpr-hide-briefing") === "1";
      modal.hidden = false;
      if (closeBtn) closeBtn.focus();
    };

    const closeBriefing = () => {
      persistPref();
      modal.hidden = true;
      if (lastFocusedBeforeBriefing && typeof lastFocusedBeforeBriefing.focus === "function") {
        lastFocusedBeforeBriefing.focus();
      }
      lastFocusedBeforeBriefing = null;
    };

    dontShow.addEventListener("change", persistPref);
    if (openBtn) openBtn.addEventListener("click", openBriefing);
    if (closeBtn) closeBtn.addEventListener("click", closeBriefing);
    if (startBtn) startBtn.addEventListener("click", closeBriefing);
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeBriefing();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !modal.hidden) closeBriefing();
    });

    if (!skipAutoOpen && safeStorageGet("lpr-hide-briefing") !== "1") {
      openBriefing();
    }
  }

  async function boot() {
    initTheme();
    initLang();
    await loadData();
    const hasSharedScenario = applyUrlParams();
    initBriefing(hasSharedScenario);
    renderFxBanner();
    updateTierButtonLabels();
    populateDropdowns();
    renderKPIs();
    renderChangelog();
    renderTierChart();
    bindEvents();
    syncPriceRangeUI();
    renderColumnsPopover();
    applyColumnVisibility();
    renderTable(false);
    loadCrossRadarData();
  }

  boot().catch((err) => {
    console.error("Failed to initialize LLM Pricing Radar:", err);
    const statusText = document.querySelector("#last-updated-badge .status-text");
    if (statusText) statusText.textContent = state.lang === "es" ? "Error de carga" : "Load error";
    const tbody = document.getElementById("models-tbody");
    if (tbody) {
      const msg = state.lang === "es"
        ? "No se pudieron cargar los datos de precios. Recarga la página o verifica los archivos en docs/data/."
        : "Failed to load pricing data. Please reload the page or verify docs/data/ files.";
      tbody.innerHTML = `<tr class="empty-row"><td colspan="10" class="empty-state-cell"><p>${escapeHtml(msg)}</p></td></tr>`;
    }
  });
})();

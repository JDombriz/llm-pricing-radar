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

  const state = {
    latest: null,
    changelog: [],
    history: [],
    search: "",
    provider: "",
    tier: "all",
    caps: new Set(),
    sortKey: "blended_per_1m",
    sortDir: "asc",
    sim: { ...PRESETS.rag },
    baselineId: "",
  };

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function fmtUsd(val, decimals = 3) {
    if (val === null || val === undefined || Number.isNaN(val)) return "—";
    if (val === 0) return "$0.00";
    if (val < 0.01) return "$" + val.toFixed(4);
    return "$" + val.toFixed(decimals);
  }

  function fmtMonthly(val) {
    if (val === null || val === undefined || Number.isNaN(val)) return "—";
    if (val === 0) return "$0.00";
    if (val < 1) return "$" + val.toFixed(3);
    if (val < 100) return "$" + val.toFixed(2);
    return "$" + Math.round(val).toLocaleString("en-US");
  }

  function fmtCtx(tokens) {
    if (!tokens) return "—";
    if (tokens >= 1_000_000) return (tokens / 1_000_000).toFixed(1).replace(/\.0$/, "") + "M";
    if (tokens >= 1_000) return Math.round(tokens / 1_000) + "K";
    return String(tokens);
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

  function initTheme() {
    const saved = localStorage.getItem("lpr-theme") || "dark";
    document.documentElement.setAttribute("data-theme", saved);
    const btn = document.getElementById("theme-toggle");
    btn.textContent = saved === "dark" ? "Light mode" : "Dark mode";
    btn.addEventListener("click", () => {
      const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      localStorage.setItem("lpr-theme", next);
      btn.textContent = next === "dark" ? "Light mode" : "Dark mode";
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
    document.getElementById("last-updated-badge").textContent = "Updated " + s.date;
    document.getElementById("kpi-total-models").textContent = s.total_models.toLocaleString("en-US");
    document.getElementById("kpi-paid-free").textContent = `${s.paid_models} paid · ${s.free_models} free`;
    document.getElementById("kpi-providers").textContent = String(s.provider_count);
    document.getElementById("kpi-litellm").textContent = `${s.litellm_matched_count} LiteLLM matched`;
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
      badge.textContent = "No history";
      list.innerHTML = "<p class='section-desc'>No changelog entries recorded yet.</p>";
      return;
    }

    const latestDiff = state.changelog[0];
    const st = latestDiff.stats || {};
    if (latestDiff.is_baseline) {
      badge.textContent = `Baseline (${latestDiff.date})`;
    } else {
      const total = (st.added_count || 0) + (st.removed_count || 0) + (st.price_drops_count || 0) + (st.price_increases_count || 0);
      badge.textContent = `${total} events on ${latestDiff.date}`;
    }

    list.innerHTML = state.changelog
      .slice(0, 14)
      .map((entry) => {
        const items = [];
        if (entry.is_baseline) {
          items.push("<li>Initial baseline snapshot recorded.</li>");
        } else {
          for (const a of entry.added || []) {
            items.push(`<li><strong>Added:</strong> ${escapeHtml(a.name)} (${escapeHtml(a.provider)}) — ${fmtUsd(a.blended_per_1m)}/1M</li>`);
          }
          for (const r of entry.removed || []) {
            items.push(`<li><strong>Removed:</strong> ${escapeHtml(r.name)} (${escapeHtml(r.provider)})</li>`);
          }
          for (const c of entry.price_changes || []) {
            const sign = c.blended_pct_change > 0 ? "+" : "";
            items.push(
              `<li><strong>Price ${escapeHtml(c.direction)}:</strong> ${escapeHtml(c.name)} ` +
              `${fmtUsd(c.old_blended_per_1m)} → ${fmtUsd(c.new_blended_per_1m)} (${sign}${c.blended_pct_change}%)</li>`
            );
          }
          if (!items.length) {
            items.push("<li>No price or catalog changes detected.</li>");
          }
        }
        return `
          <div class="changelog-day">
            <div class="changelog-day-head">
              <strong>${escapeHtml(entry.date)}</strong>
              <span class="badge badge-muted">${entry.is_baseline ? "Baseline" : `${items.length} updates`}</span>
            </div>
            <ul class="changelog-items">${items.join("")}</ul>
          </div>
        `;
      })
      .join("");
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

    const baseSelect = document.getElementById("sim-baseline");
    const paidModels = models.filter((m) => m.blended_per_1m > 0);
    const preferred = paidModels.find((m) => m.id === "openai/gpt-4o") ||
      paidModels.find((m) => m.id.includes("gpt-4o")) ||
      paidModels.find((m) => m.id.includes("claude")) ||
      paidModels[0];

    for (const m of paidModels) {
      const opt = document.createElement("option");
      opt.value = m.id;
      opt.textContent = `${m.provider}: ${m.name} (${fmtUsd(m.blended_per_1m)}/1M)`;
      baseSelect.appendChild(opt);
    }
    if (preferred) {
      state.baselineId = preferred.id;
      baseSelect.value = preferred.id;
    }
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

  function renderTable() {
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

    rows.sort((a, b) => {
      const key = state.sortKey;
      const dir = state.sortDir === "asc" ? 1 : -1;
      const va = a[key];
      const vb = b[key];
      if (va === null || va === undefined) return 1;
      if (vb === null || vb === undefined) return -1;
      if (typeof va === "string") return va.localeCompare(vb) * dir;
      return (va - vb) * dir;
    });

    document.getElementById("results-count").textContent = `${rows.length} models`;

    tbody.innerHTML = rows
      .map((m) => {
        const tierBadgeClass =
          m.tier === "free" ? "badge-green" :
          m.tier === "budget" ? "badge-accent" :
          m.tier === "mid" ? "badge-amber" : "badge-red";

        let deltaHtml = "<span class='badge badge-muted'>—</span>";
        if (m.vs_baseline !== null) {
          if (m.id === state.baselineId) {
            deltaHtml = "<span class='badge badge-muted'>Baseline</span>";
          } else if (m.vs_baseline <= -1) {
            deltaHtml = `<span class="badge badge-green">${m.vs_baseline.toFixed(1)}%</span>`;
          } else if (m.vs_baseline >= 1) {
            deltaHtml = `<span class="badge badge-red">+${m.vs_baseline.toFixed(1)}%</span>`;
          } else {
            deltaHtml = "<span class='badge badge-muted'>~0%</span>";
          }
        }

        const caps = [];
        if (m.supports_vision) caps.push("<span class='cap-tag'>Vision</span>");
        if (m.supports_tools) caps.push("<span class='cap-tag'>Tools</span>");
        if (m.supports_reasoning) caps.push("<span class='cap-tag'>Reason</span>");
        if (m.supports_prompt_caching) caps.push("<span class='cap-tag'>Cache</span>");
        if (m.supports_batch) caps.push("<span class='cap-tag'>Batch</span>");

        return `
          <tr data-model-id="${escapeHtml(m.id)}">
            <td class="model-name-cell" title="${escapeHtml(m.id)}">${escapeHtml(m.name)}</td>
            <td>${escapeHtml(m.provider)}</td>
            <td><span class="badge ${tierBadgeClass}">${escapeHtml(m.tier)}</span></td>
            <td class="num">${fmtCtx(m.context_length)}</td>
            <td class="num">${fmtUsd(m.input_per_1m, 3)}</td>
            <td class="num">${fmtUsd(m.output_per_1m, 3)}</td>
            <td class="num"><strong>${fmtUsd(m.blended_per_1m, 3)}</strong></td>
            <td class="num"><strong>${fmtMonthly(m.monthly_cost)}</strong></td>
            <td class="num">${deltaHtml}</td>
            <td><div class="cap-tags">${caps.join("")}</div></td>
          </tr>
        `;
      })
      .join("");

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
      wrap.innerHTML = "<p class='section-desc'>No paid models with context length match current filters.</p>";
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
        return `<line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="var(--border)" stroke-dasharray="3,3" />
                <text x="${pad.left - 8}" y="${y}" fill="var(--text-muted)" font-size="10" text-anchor="end" dominant-baseline="middle">$${v}</text>`;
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
        <text x="${W / 2}" y="${H - 4}" fill="var(--text-muted)" font-size="11" text-anchor="middle">Context Window (log scale)</text>
        <text x="14" y="${H / 2}" fill="var(--text-muted)" font-size="11" text-anchor="middle" transform="rotate(-90 14 ${H / 2})">Blended $/1M (log)</text>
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
          ${escapeHtml(model.provider)} · ${escapeHtml(model.tier)}<br>
          Blended: <strong>${fmtUsd(model.blended_per_1m)}/1M</strong><br>
          Context: ${fmtCtx(model.context_length)}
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
    const maxVal = Math.max(...tiers.map((t) => medians[t] || 0), 1);

    const W = 440;
    const H = 290;
    const pad = { top: 24, right: 20, bottom: 44, left: 48 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;
    const barW = plotW / tiers.length * 0.56;
    const step = plotW / tiers.length;

    const bars = tiers
      .map((t, i) => {
        const val = medians[t] || 0;
        const barH = (val / maxVal) * plotH;
        const x = pad.left + i * step + (step - barW) / 2;
        const y = pad.top + plotH - barH;
        const color = TIER_COLORS[t] || "#4f8cff";
        return `
          <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="6" fill="${color}" fill-opacity="0.88" />
          <text x="${(x + barW / 2).toFixed(1)}" y="${(y - 6).toFixed(1)}" fill="var(--text)" font-size="11" font-weight="600" text-anchor="middle">${fmtUsd(val, 2)}</text>
          <text x="${(x + barW / 2).toFixed(1)}" y="${H - 22}" fill="var(--text)" font-size="11" text-anchor="middle" style="text-transform:capitalize">${t}</text>
          <text x="${(x + barW / 2).toFixed(1)}" y="${H - 8}" fill="var(--text-muted)" font-size="10" text-anchor="middle">${counts[t] || 0} models</text>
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
      ["Tier", model.tier],
      ["Context Window", fmtCtx(model.context_length)],
      ["Max Output Tokens", model.max_output_tokens ? fmtCtx(model.max_output_tokens) : "—"],
      ["Input / 1M", fmtUsd(model.input_per_1m, 4)],
      ["Output / 1M", fmtUsd(model.output_per_1m, 4)],
      ["Blended / 1M (3:1)", fmtUsd(model.blended_per_1m, 4)],
      ["Cache Read / 1M", model.cache_read_per_1m !== null ? fmtUsd(model.cache_read_per_1m, 4) : "Not supported"],
      ["Batch In / Out / 1M", model.supports_batch ? `${fmtUsd(model.batch_input_per_1m, 3)} / ${fmtUsd(model.batch_output_per_1m, 3)}` : "Not supported"],
      ["Estimated Monthly Cost", fmtMonthly(computeMonthlyCost(model))],
      ["Deprecation Date", model.deprecation_date || "Active"],
    ];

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

    const syncSimUI = () => {
      document.getElementById("sim-input-m").value = state.sim.inputM;
      document.getElementById("sim-input-m-val").textContent = state.sim.inputM + "M";
      document.getElementById("sim-output-m").value = state.sim.outputM;
      document.getElementById("sim-output-m-val").textContent = state.sim.outputM + "M";
      document.getElementById("sim-cache-pct").value = state.sim.cachePct;
      document.getElementById("sim-cache-pct-val").textContent = state.sim.cachePct + "%";
      document.getElementById("sim-batch-toggle").checked = state.sim.batch;
      renderTable();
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
      renderTable();
    });

    document.getElementById("search-input").addEventListener("input", (e) => {
      state.search = e.target.value;
      renderTable();
    });
    document.getElementById("provider-filter").addEventListener("change", (e) => {
      state.provider = e.target.value;
      renderTable();
    });

    document.querySelectorAll(".tier-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".tier-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.tier = btn.dataset.tier;
        renderTable();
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
        renderTable();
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
        document.querySelectorAll("th.sortable").forEach((el) => el.classList.remove("sort-asc", "sort-desc"));
        th.classList.add(state.sortDir === "asc" ? "sort-asc" : "sort-desc");
        renderTable();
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
        btn.textContent = "Copied!";
        setTimeout(() => {
          btn.textContent = "Copy ID";
        }, 1400);
      } catch (_) {}
    });
  }

  async function boot() {
    initTheme();
    await loadData();
    populateDropdowns();
    renderKPIs();
    renderChangelog();
    renderTierChart();
    bindEvents();
    renderTable();
  }

  boot().catch((err) => {
    console.error("Failed to initialize LLM Pricing Radar:", err);
  });
})();

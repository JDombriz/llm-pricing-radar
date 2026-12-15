(function () {
  "use strict";

  function positionTooltip(tooltip, ev) {
    const pad = 12;
    const vw = window.innerWidth || document.documentElement.clientWidth || 1280;
    const vh = window.innerHeight || document.documentElement.clientHeight || 800;
    const tw = tooltip.offsetWidth || 220;
    const th = tooltip.offsetHeight || 90;
    const left = Math.min(Math.max(pad, ev.clientX + 12), Math.max(pad, vw - tw - pad));
    const top = Math.min(Math.max(pad, ev.clientY + 12), Math.max(pad, vh - th - pad));
    tooltip.style.left = left + "px";
    tooltip.style.top = top + "px";
  }

  function renderScatterChart(models, deps) {
    const { t, tierLabel, fmtUsd, fmtCtx, fmtNum, isEur, convertCurrency, escapeHtml, openModal, TIER_COLORS } = deps;
    const wrap = document.getElementById("scatter-chart-wrap");
    if (!wrap) return;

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
        const fill = TIER_COLORS[m.tier] || "var(--chart-budget)";
        return `<circle class="scatter-pt" data-model-id="${escapeHtml(m.id)}" cx="${cx}" cy="${cy}" r="5" fill="${fill}" fill-opacity="0.9" stroke="var(--surface)" stroke-width="1.2" style="cursor:pointer" />`;
      })
      .join("");

    const legendHtml = ["budget", "mid", "flagship"]
      .map((tk) => `<span class="chart-legend-item"><span class="legend-dot" style="background:${TIER_COLORS[tk]}"></span>${escapeHtml(tierLabel(tk))}</span>`)
      .join("");

    wrap.innerHTML = `
      <div class="chart-legend" aria-hidden="true">${legendHtml}</div>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Price versus Context Window scatter plot">
        ${gridLines}
        <text x="${W / 2}" y="${H - 4}" fill="var(--text-muted)" font-size="11" text-anchor="middle">${escapeHtml(t("chart_x_axis"))}</text>
        <text x="14" y="${H / 2}" fill="var(--text-muted)" font-size="11" text-anchor="middle" transform="rotate(-90 14 ${H / 2})">${escapeHtml(t("chart_y_axis"))}</text>
        ${circles}
      </svg>
    `;

    const modelById = new Map(pts.map((m) => [m.id, m]));
    const tooltip = document.getElementById("chart-tooltip");
    wrap.querySelectorAll(".scatter-pt").forEach((el) => {
      const model = modelById.get(el.getAttribute("data-model-id"));
      if (!model) return;
      el.addEventListener("mouseenter", (ev) => {
        tooltip.innerHTML = `
          <strong>${escapeHtml(model.name)}</strong><br>
          ${escapeHtml(model.provider)} · ${escapeHtml(tierLabel(model.tier))}<br>
          ${escapeHtml(t("tooltip_blended"))}: <strong>${fmtUsd(model.blended_per_1m)}/1M</strong><br>
          ${escapeHtml(t("tooltip_context"))}: ${fmtCtx(model.context_length)}
        `;
        tooltip.hidden = false;
        positionTooltip(tooltip, ev);
      });
      el.addEventListener("mousemove", (ev) => {
        positionTooltip(tooltip, ev);
      });
      el.addEventListener("mouseleave", () => {
        tooltip.hidden = true;
      });
      el.addEventListener("click", () => openModal(model));
    });
  }

  function renderTierChart(deps) {
    const { state, tierLabel, fmtUsd, fmtNum, escapeHtml, TIER_COLORS } = deps;
    const wrap = document.getElementById("tier-chart-wrap");
    if (!wrap) return;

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
        const color = TIER_COLORS[tierKey] || "var(--chart-budget)";
        return `
          <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="6" fill="${color}" fill-opacity="0.95" stroke="var(--border-strong)" stroke-width="1" />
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

  window.LPR_CHARTS = { renderScatterChart, renderTierChart };
})();

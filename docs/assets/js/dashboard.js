// UK Crime dashboard.
(function () {
  "use strict";
  var $ = FS.$, $$ = FS.$$, esc = FS.esc, fmt = FS.fmt, icon = FS.icon;
  var DB, charts = {}, state = { trend: "full", harmonise: true, force: null };
  var BLUE = "#1F6A8C", BLUE_MID = "#3A93BD", GREY = "#B4BBBF", AMBER = "#2F3437", BERRY = "#1F6A8C", S1 = "#4FB3DE", S2 = "#2F3437";
  var PALETTE = ["#4FB3DE", "#2F3437", "#9AA3A9", "#1F6A8C", "#BFE6F5", "#A9DDF2", "#454B50", "#B4BBBF"];

  Chart.defaults.font.family = '"Inter", "Segoe UI", system-ui, sans-serif';
  Chart.defaults.font.size = window.innerWidth < 600 ? 12 : 14;
  Chart.defaults.color = "#596065";
  Chart.defaults.borderColor = "#E6E4DD";
  Chart.defaults.plugins.tooltip.backgroundColor = "#2F3437";
  Chart.defaults.plugins.tooltip.padding = 10;
  Chart.defaults.plugins.tooltip.cornerRadius = 8;
  Chart.defaults.animation.duration = 1100;
  Chart.defaults.animation.easing = "easeOutQuart";

  var M = function (v) { return (v / 1e6).toFixed(v >= 1e7 ? 1 : 2) + "M"; };
  function total() { return DB.val("SELECT SUM(crimes) FROM crime_types"); }
  function chart(id, cfg) { if (charts[id]) { charts[id].destroy(); } charts[id] = new Chart(document.getElementById(id), cfg); return charts[id]; }
  // Create a chart when its box scrolls into view; after that, redraw immediately.
  var seen = {};
  function lazy(id, draw) { if (seen[id]) { draw(); return; } MOTION.whenVisible(document.getElementById(id + "-box"), function () { seen[id] = true; draw(); }); }

  function renderState() {
    var n = FS.Log.all().length;
    $("#data-state").innerHTML = FS.DB.edited
      ? '<span class="pill-note">' + icon("edit") + "Showing your edited results" + (n ? " · " + n + " change" + (n === 1 ? "" : "s") : "") + '</span><button class="btn btn-sm btn-ghost-light" type="button" id="reset-db">' + icon("refresh") + "Reset to original data</button>"
      : '<span class="pill-note"><span class="live-dot" aria-hidden="true"></span>&nbsp;Results of the full Spark run · ' + fmt.n(total()) + " records</span>";
    var r = $("#reset-db");
    if (r) r.addEventListener("click", function () { FS.UI.confirm("Reset to the original data?", "This removes every change you made to the results in this browser.", "Reset data", true).then(function (ok) { if (ok) { DB.reset(); FS.UI.toast("Data reset to the original results.", "ok"); } }); });
  }

  function renderKpis() {
    var t = total();
    var full = DB.rows("SELECT * FROM v_full_years");
    var first = full[0], last = full[full.length - 1];
    var peak = full.reduce(function (a, r) { return r.crimes > a.crimes ? r : a; }, full[0] || { crimes: 0 });
    var types = DB.rows("SELECT * FROM v_crime_types");
    var met = DB.one("SELECT force, crimes FROM forces WHERE crimes IS NOT NULL ORDER BY crimes DESC LIMIT 1");
    var tiles = [
      { k: "total", label: "Records analysed", ic: "database", v: t, f: M, d: '<span class="delta flat">police.uk street-level data</span>' },
      { k: "change", label: "Change " + first.year + " → " + last.year, ic: "chart", v: (last.crimes / first.crimes - 1) * 100, f: function (v) { return (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(1) + "%"; }, d: '<span class="delta flat">full years only</span>' },
      { k: "peak", label: "Peak full year", ic: "zap", v: peak.year, f: function (v) { return String(Math.round(v)); }, d: '<span class="delta flat">' + M(peak.crimes) + " records</span>" },
      { k: "asb", label: "Anti-social behaviour", ic: "users", v: types[0].share_pct, f: function (v) { return v.toFixed(1) + "%"; }, d: '<span class="delta flat">largest category</span>' },
      { k: "force", label: "Largest force share", ic: "shield", v: met.crimes / t * 100, f: function (v) { return v.toFixed(1) + "%"; }, d: '<span class="delta flat">' + esc(met.force.replace(" Service", "")) + "</span>" },
      { k: "cats", label: "Categories", ic: "layers", v: types.length, f: function (v) { return String(Math.round(v)); }, d: '<span class="delta flat">after merging 2013 renames</span>' }
    ];
    $("#kpis").innerHTML = tiles.map(function (x) { return '<button class="kpi hover-lift shine" type="button" data-k="' + x.k + '" data-tilt><span class="label">' + icon(x.ic) + x.label + '</span><span class="value">0</span>' + x.d + "</button>"; }).join("");
    tiles.forEach(function (x) { FS.UI.countUp($('[data-k="' + x.k + '"] .value'), x.v, x.f); });
    $$("#kpis .kpi").forEach(function (b) { b.addEventListener("click", function () { kpiModal(b.dataset.k); }); });
    MOTION.tilt($("#kpis"));
  }

  function renderTrend() {
    var rows = DB.rows("SELECT * FROM yearly ORDER BY year");
    var shown = state.trend === "all" ? rows : rows.filter(function (r) { return r.coverage === "full year"; });
    var full = rows.filter(function (r) { return r.coverage === "full year"; });
    var lo = full.reduce(function (a, r) { return r.crimes < a.crimes ? r : a; }, full[0]);
    var hi = full.reduce(function (a, r) { return r.crimes > a.crimes ? r : a; }, full[0]);
    var after = full.filter(function (r) { return r.year > lo.year; });
    var rec = after.reduce(function (a, r) { return !a || r.crimes > a.crimes ? r : a; }, null);
    var first = full[0], last = full[full.length - 1];
    $("#trend-note").textContent = "From " + M(first.crimes) + " in " + first.year + ", records fell to " + M(lo.crimes) + " in " + lo.year +
      (rec && rec.year !== last.year ? ", recovered to " + M(rec.crimes) + " by " + rec.year : "") + " and ended " + last.year + " at " + M(last.crimes) + ".";
    $("#trend-warn").hidden = state.trend !== "all";
    $$("#trend-seg button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === state.trend)); });
    lazy("trend", function () {
      chart("trend", {
        type: "bar",
        data: { labels: shown.map(function (r) { return r.coverage === "full year" ? String(r.year) : r.year + " (" + (r.coverage === "December only" ? "Dec only" : "part") + ")"; }),
          datasets: [{ data: shown.map(function (r) { return r.crimes; }), backgroundColor: shown.map(function (r) { return r.coverage !== "full year" ? AMBER : r.year === hi.year || r.year === lo.year ? BLUE : BLUE_MID; }), borderRadius: 6, maxBarThickness: 54 }] },
        options: { maintainAspectRatio: false,
          plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (c) { var r = shown[c.dataIndex]; return [" " + fmt.n(r.crimes) + " records", " " + r.coverage]; } } } },
          scales: { y: { beginAtZero: true, ticks: { callback: function (v) { return M(v); } } }, x: { grid: { display: false } } } }
      });
    });
  }

  function renderYoy() {
    var rows = DB.rows("SELECT * FROM v_full_years WHERE change_pct IS NOT NULL");
    lazy("yoy", function () {
      chart("yoy", {
        type: "bar",
        data: { labels: rows.map(function (r) { return String(r.year); }), datasets: [{ data: rows.map(function (r) { return r.change_pct; }), backgroundColor: rows.map(function (r) { return r.change_pct >= 0 ? BERRY : GREY; }), borderRadius: 4, maxBarThickness: 34 }] },
        options: { maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (c) { return " " + (c.parsed.y >= 0 ? "+" : "") + c.parsed.y.toFixed(1) + "% on " + (Number(c.label) - 1); } } } },
          scales: { y: { ticks: { callback: function (v) { return (v > 0 ? "+" : "") + v + "%"; } } }, x: { grid: { display: false } } } }
      });
    });
  }

  function typeRows() {
    return state.harmonise ? DB.rows("SELECT crime_type AS label, SUM(crimes) AS crimes FROM crime_types GROUP BY crime_type ORDER BY crimes DESC")
      : DB.rows("SELECT crime_type_raw AS label, crimes, crime_type_raw <> crime_type AS renamed FROM crime_types ORDER BY crimes DESC");
  }

  function renderDonut() {
    var rows = DB.rows("SELECT * FROM v_crime_types"), t = total();
    var top = rows.slice(0, 2), rest = rows.slice(2).reduce(function (a, r) { return a + r.crimes; }, 0);
    lazy("donut", function () {
      chart("donut", {
        type: "doughnut",
        data: { labels: top.map(function (r) { return r.crime_type; }).concat(["Everything else"]), datasets: [{ data: top.map(function (r) { return r.crimes; }).concat([rest]), backgroundColor: [S1, S2, "#D5DADC"], borderColor: "#fff", borderWidth: 3, hoverOffset: 12 }] },
        options: { maintainAspectRatio: false, cutout: "64%", animation: { animateRotate: true, duration: 1400 },
          plugins: { legend: { position: "bottom", labels: { boxWidth: 12, padding: 12 } }, tooltip: { callbacks: { label: function (c) { return " " + c.label + ": " + (100 * c.parsed / t).toFixed(1) + "% (" + M(c.parsed) + ")"; } } } } }
      });
    });
  }

  function renderTypes() {
    var rows = typeRows(), t = total();
    $("#types-note").textContent = state.harmonise ? rows.length + " categories after merging labels renamed in 2013. Click a bar for the detail." : rows.length + " categories as published. The pre-2013 labels (amber) split the totals.";
    lazy("types", function () {
      chart("types", {
        type: "bar",
        data: { labels: rows.map(function (r) { return r.label; }), datasets: [{ data: rows.map(function (r) { return r.crimes; }), backgroundColor: rows.map(function (r, i) { return r.renamed ? AMBER : i < 2 ? BLUE : GREY; }), borderRadius: 4, maxBarThickness: 22 }] },
        options: { indexAxis: "y", maintainAspectRatio: false,
          plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (c) { return " " + fmt.n(c.parsed.x) + " records · " + (100 * c.parsed.x / t).toFixed(1) + "%"; } } } },
          scales: { x: { beginAtZero: true, ticks: { callback: function (v) { return M(v); } } }, y: { grid: { display: false } } },
          onClick: function (e, els) { if (els.length) typeModal(rows[els[0].index].label); },
          onHover: function (e, els) { e.native.target.style.cursor = els.length ? "pointer" : "default"; } }
      });
    });
  }

  function forces() { return DB.rows("SELECT force, crimes FROM forces WHERE crimes IS NOT NULL ORDER BY crimes DESC"); }
  function shortName(f) { return f.replace(" Police Service", "").replace(" Police", "").replace(" Constabulary", ""); }

  function renderForce() {
    var list = forces();
    if (!state.force || !list.some(function (f) { return f.force === state.force; })) state.force = list.length ? list[list.length - 1].force : null;
    $("#forces").innerHTML = list.map(function (f) { return '<button type="button" data-f="' + esc(f.force) + '" aria-pressed="' + (f.force === state.force) + '">' + esc(shortName(f.force)) + "</button>"; }).join("");
    if (!state.force) return;
    var mix = DB.rows("SELECT * FROM v_force_mix WHERE force = ? ORDER BY crimes DESC", [state.force]);
    var f = list.find(function (x) { return x.force === state.force; });
    $("#legend-force").textContent = shortName(state.force);
    var g = mix.slice().sort(function (a, b) { return Math.abs(b.share_of_force_pct - b.share_of_uk_pct) - Math.abs(a.share_of_force_pct - a.share_of_uk_pct); })[0];
    var d = g ? g.share_of_force_pct - g.share_of_uk_pct : 0;
    $("#force-finding").innerHTML = "<strong>" + esc(state.force) + "</strong> records " + fmt.n(f.crimes) + " crimes, " + (100 * f.crimes / total()).toFixed(1) + "% of the UK total. Its biggest difference from the national mix is <strong>" + esc((g && g.crime_type || "").toLowerCase()) + "</strong>: " + (g ? g.share_of_force_pct.toFixed(1) : 0) + "% of its records against " + (g ? g.share_of_uk_pct.toFixed(1) : 0) + "% nationally (" + (d >= 0 ? "+" : "−") + Math.abs(d).toFixed(1) + " points).";
    lazy("mix", function () {
      chart("mix", {
        type: "bar",
        data: { labels: mix.map(function (r) { return r.crime_type; }), datasets: [
          { label: shortName(state.force), data: mix.map(function (r) { return r.share_of_force_pct; }), backgroundColor: S1, borderRadius: 4, maxBarThickness: 16 },
          { label: "UK", data: mix.map(function (r) { return r.share_of_uk_pct; }), backgroundColor: S2, borderRadius: 4, maxBarThickness: 16 }] },
        options: { indexAxis: "y", maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (c) { return " " + c.dataset.label + ": " + c.parsed.x.toFixed(1) + "% of records"; } } } },
          scales: { x: { beginAtZero: true, max: 45, ticks: { callback: function (v) { return v + "%"; } } }, y: { grid: { display: false } } } }
      });
    });
    lazy("gap", function () {
      var diffs = mix.map(function (r) { return r.share_of_force_pct - r.share_of_uk_pct; });
      chart("gap", {
        type: "bar",
        data: { labels: mix.map(function (r) { return r.crime_type; }), datasets: [{ data: diffs, backgroundColor: diffs.map(function (x) { return x >= 0 ? BERRY : GREY; }), borderRadius: 4, maxBarThickness: 20 }] },
        options: { indexAxis: "y", maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (c) { return " " + (c.parsed.x >= 0 ? "+" : "") + c.parsed.x.toFixed(1) + " points vs UK"; } } } },
          scales: { x: { suggestedMin: -12, suggestedMax: 12, ticks: { callback: function (v) { return (v > 0 ? "+" : "") + v; } }, title: { display: true, text: "Points above or below the national share" } }, y: { grid: { display: false }, ticks: { display: false } } } }
      });
    });
  }

  function renderAsb() {
    var rows = DB.rows("SELECT force, asb_crimes, crimes FROM forces WHERE asb_crimes IS NOT NULL ORDER BY asb_crimes DESC");
    lazy("asb", function () {
      chart("asb", {
        type: "bar",
        data: { labels: rows.map(function (r) { return shortName(r.force); }), datasets: [{ data: rows.map(function (r) { return r.asb_crimes; }), backgroundColor: rows.map(function (r) { return r.crimes ? BLUE : GREY; }), borderRadius: 4, maxBarThickness: 18 }] },
        options: { indexAxis: "y", maintainAspectRatio: false,
          plugins: { legend: { display: false }, tooltip: { callbacks: { title: function (c) { return rows[c[0].dataIndex].force; }, label: function (c) { var r = rows[c.dataIndex]; return [" " + fmt.n(r.asb_crimes) + " anti-social behaviour records"].concat(r.crimes ? [" " + (100 * r.asb_crimes / r.crimes).toFixed(1) + "% of the force's records"] : []); } } } },
          scales: { x: { beginAtZero: true, ticks: { callback: function (v) { return M(v); } } }, y: { grid: { display: false } } },
          onClick: function (e, els) { if (!els.length) return; var r = rows[els[0].index]; if (r.crimes) { state.force = r.force; renderForce(); $("#forces").scrollIntoView({ behavior: "smooth", block: "center" }); FS.UI.toast("Comparing " + shortName(r.force) + " with the UK.", "info"); } else FS.UI.toast(r.force + ": " + fmt.n(r.asb_crimes) + " anti-social behaviour records. Totals were kept only for the five largest forces.", "info"); },
          onHover: function (e, els) { e.native.target.style.cursor = els.length ? "pointer" : "default"; } }
      });
    });
  }

  // ---------------------------------------------------------------- pop-ups
  function typeModal(label) {
    var t = total();
    var raw = state.harmonise ? DB.rows("SELECT crime_type_raw, crimes FROM crime_types WHERE crime_type = ? ORDER BY crimes DESC", [label]) : DB.rows("SELECT crime_type_raw, crimes FROM crime_types WHERE crime_type_raw = ?", [label]);
    var sum = raw.reduce(function (a, r) { return a + r.crimes; }, 0);
    var rank = DB.rows("SELECT crime_type FROM v_crime_types").map(function (r) { return r.crime_type; }).indexOf(state.harmonise ? label : (DB.val("SELECT crime_type FROM crime_types WHERE crime_type_raw = ?", [label]))) + 1;
    var forcesWith = DB.rows("SELECT force, share_of_force_pct, share_of_uk_pct FROM v_force_mix WHERE crime_type = ? ORDER BY share_of_force_pct DESC", [raw[0] ? raw[0].crime_type_raw : label]);
    var m = FS.UI.modal({
      title: label, subtitle: fmt.n(sum) + " records · " + (100 * sum / t).toFixed(1) + "% of all records · rank " + rank + " of " + DB.val("SELECT COUNT(*) FROM v_crime_types"),
      body: (raw.length > 1 ? "<p>Merged from " + raw.length + " published labels:</p><ul>" + raw.map(function (r) { return "<li>" + esc(r.crime_type_raw) + ": " + fmt.n(r.crimes) + "</li>"; }).join("") + "</ul>" : "") +
        (forcesWith.length ? '<div class="table-wrap" style="max-height:none"><table class="data"><thead><tr><th>Force</th><th class="num">Share of force</th><th class="num">UK share</th></tr></thead><tbody>' + forcesWith.map(function (r) { return "<tr><td>" + esc(r.force) + '</td><td class="num">' + r.share_of_force_pct.toFixed(1) + '%</td><td class="num">' + r.share_of_uk_pct.toFixed(1) + "%</td></tr>"; }).join("") + "</tbody></table></div>" : '<p class="muted small">Force-level shares were kept for each large force\'s five most common crime types; this one is not among them.</p>'),
      foot: '<button class="btn btn-primary" type="button" data-x>Close</button>'
    });
    m.$("[data-x]").addEventListener("click", m.close);
  }

  function kpiModal(k) {
    var rows = DB.rows("SELECT * FROM yearly ORDER BY year");
    var m = FS.UI.modal({
      wide: true, title: k === "force" ? "Records by force" : "Records per year",
      body: k === "force"
        ? '<div class="table-wrap" style="max-height:none"><table class="data"><thead><tr><th>Force</th><th class="num">Records</th><th class="num">Share of UK</th></tr></thead><tbody>' + forces().map(function (f) { return "<tr><td>" + esc(f.force) + '</td><td class="num">' + fmt.n(f.crimes) + '</td><td class="num">' + (100 * f.crimes / total()).toFixed(1) + "%</td></tr>"; }).join("") + '</tbody></table></div><p class="small muted">Totals were kept for the five largest of the 45 forces.</p>'
        : '<div class="table-wrap" style="max-height:none"><table class="data"><thead><tr><th>Year</th><th class="num">Records</th><th>Coverage</th></tr></thead><tbody>' + rows.map(function (r) { return "<tr><td>" + r.year + '</td><td class="num">' + fmt.n(r.crimes) + '</td><td><span class="pill ' + (r.coverage === "full year" ? "good" : "warn") + '">' + esc(r.coverage) + "</span></td></tr>"; }).join("") + "</tbody></table></div>",
      foot: '<button class="btn" type="button" data-x>Close</button><a class="btn btn-primary" href="insights.html">Read the insights</a>'
    });
    m.$("[data-x]").addEventListener("click", m.close);
  }

  function renderAll() { renderState(); renderKpis(); renderTrend(); renderYoy(); renderDonut(); renderTypes(); renderForce(); renderAsb(); }

  FS.boot("dashboard", {
    ready: function () {
      DB = FS.DB;
      MOTION.init();
      $("#trend-seg").addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) { state.trend = b.dataset.v; renderTrend(); } });
      $("#harmonise").addEventListener("change", function (e) { state.harmonise = e.target.checked; renderTypes(); });
      $("#forces").addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) { state.force = b.dataset.f; renderForce(); } });
      document.addEventListener("fs:data", renderAll);
      renderAll();
    }
  });
})();

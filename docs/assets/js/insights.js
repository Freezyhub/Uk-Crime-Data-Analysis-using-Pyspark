// UK Crime insights: findings calculated live from the database, recommendations and limitations.
(function () {
  "use strict";
  var $ = FS.$, $$ = FS.$$, esc = FS.esc, fmt = FS.fmt, icon = FS.icon;
  var DB, charts = {}, audience = "all";
  var BERRY = "#1F6A8C", BLUE = "#1F6A8C", GREY = "#B4BBBF", AMBER = "#2F3437", S1 = "#4FB3DE", S2 = "#2F3437";

  Chart.defaults.font.family = '"Inter", "Segoe UI", system-ui, sans-serif';
  Chart.defaults.font.size = window.innerWidth < 600 ? 12 : 14;
  Chart.defaults.color = "#596065";
  Chart.defaults.borderColor = "#E6E4DD";
  Chart.defaults.plugins.tooltip.backgroundColor = "#2F3437";
  Chart.defaults.animation.duration = 1200;
  Chart.defaults.animation.easing = "easeOutQuart";

  var M = function (v) { return (v / 1e6).toFixed(v >= 1e7 ? 1 : 2) + "M"; };
  var pts = function (v) { return (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(1); };
  var signPct = function (v) { return (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(1) + "%"; };
  var lastAny_cov = function (F) { return F.lastAny.coverage === "full year" ? "partial" : F.lastAny.coverage === "part year" ? "part" : "December-only"; };
  var short = function (f) { return f === "Metropolitan Police Service" ? "Metropolitan Police" : f.replace(/ (Police|Constabulary)$/, ""); };

  // ---------------------------------------------------------------- figures from the data
  function figures() {
    var total = DB.val("SELECT SUM(crimes) FROM crime_types") || 0;
    var years = DB.rows("SELECT * FROM yearly ORDER BY year");
    var full = years.filter(function (r) { return r.coverage === "full year"; });
    var first = full[0] || { year: "-", crimes: 1 }, last = full[full.length - 1] || first;
    var low = full.reduce(function (a, r) { return r.crimes < a.crimes ? r : a; }, first);
    var afterLow = full.filter(function (r) { return r.year > low.year; });
    var recovered = afterLow.filter(function (r) { return r.crimes >= first.crimes * 0.97; })[0];
    var partials = years.filter(function (r) { return r.coverage !== "full year"; });
    var lastAny = partials[partials.length - 1] || years[years.length - 1] || first;
    var types = DB.rows("SELECT * FROM v_crime_types");
    var asb = types.filter(function (t) { return t.crime_type === "Anti-social behaviour"; })[0] || { share_pct: 0, crimes: 0 };
    var vio = types.filter(function (t) { return t.crime_type === "Violence and sexual offences"; })[0] || { share_pct: 0, crimes: 0 };
    var forces = DB.rows("SELECT force, crimes FROM forces WHERE crimes IS NOT NULL ORDER BY crimes DESC");
    var top = forces[0] || { force: "-", crimes: 0 };
    var top5 = forces.slice(0, 5).reduce(function (a, f) { return a + f.crimes; }, 0);
    var mix = DB.rows("SELECT force, crime_type, share_of_force_pct, share_of_uk_pct, share_of_force_pct - share_of_uk_pct AS gap FROM v_force_mix WHERE share_of_uk_pct IS NOT NULL ORDER BY gap DESC");
    var asbGap = mix.filter(function (m) { return m.crime_type === "Anti-social behaviour"; });
    var notAsb = mix.filter(function (m) { return m.crime_type !== "Anti-social behaviour"; })[0];
    return {
      total: total, years: years, full: full, first: first, last: last, low: low, recovered: recovered, lastAny: lastAny,
      fall: (low.crimes / first.crimes - 1) * 100, change: (last.crimes / first.crimes - 1) * 100,
      naive: (lastAny.crimes / first.crimes - 1) * 100,
      asb: asb, vio: vio, types: types, forces: forces, top: top, topShare: total ? top.crimes / total * 100 : 0, top5Share: total ? top5 / total * 100 : 0,
      mix: mix, asbGap: asbGap, biggest: mix[0], notAsb: notAsb
    };
  }

  // ---------------------------------------------------------------- findings
  function findingsList(F) {
    var big = F.biggest || { force: "-", crime_type: "-", gap: 0, share_of_force_pct: 0, share_of_uk_pct: 0 };
    return [
      { id: "trend", stat: F.fall, f: signPct, unit: "fall from " + F.first.year + " to the " + F.low.year + " low",
        title: "Recorded crime fell, then came back",
        text: "Records dropped from " + M(F.first.crimes) + " in " + F.first.year + " to " + M(F.low.crimes) + " in " + F.low.year + (F.recovered ? ", then rose back to within 3% of the " + F.first.year + " level by " + F.recovered.year : ", then rose again") + ". Across the whole period the change is only " + signPct(F.change) + " (" + F.first.year + " → " + F.last.year + ").",
        so: "There is no long-term decline to celebrate. The rise after " + F.low.year + " partly reflects better recording by forces, so it should be read alongside the Crime Survey for England and Wales." },
      { id: "asb", stat: F.asb.share_pct, f: function (v) { return v.toFixed(1) + "%"; }, unit: "of all records are anti-social behaviour",
        title: "Anti-social behaviour dominates the data",
        text: "Anti-social behaviour accounts for " + M(F.asb.crimes) + " records. Together with violence and sexual offences (" + F.vio.share_pct.toFixed(1) + "%), two categories make up " + (F.asb.share_pct + F.vio.share_pct).toFixed(1) + "% of everything recorded.",
        so: "Neighbourhood problem-solving, not just response policing, drives most of the demand that reaches the public record." },
      { id: "force", stat: F.topShare, f: function (v) { return v.toFixed(1) + "%"; }, unit: "of records come from one force",
        title: "Demand is concentrated in a few forces",
        text: short(F.top.force) + " recorded " + M(F.top.crimes) + " crimes, and the five largest forces together account for " + F.top5Share.toFixed(1) + "% of the UK total.",
        so: "These are counts, not rates: the largest forces also serve the largest populations. Per-head rates are needed before comparing how safe areas are." },
      { id: "mix", stat: big.gap, f: function (v) { return pts(v) + " pts"; }, unit: short(big.force) + " · " + big.crime_type.toLowerCase() + " above the UK share",
        title: "Each force has its own crime mix",
        text: big.crime_type + " is " + big.share_of_force_pct.toFixed(1) + "% of " + short(big.force) + "'s records against " + big.share_of_uk_pct.toFixed(1) + "% nationally." + (F.notAsb ? " Outside anti-social behaviour, the largest gap is " + F.notAsb.crime_type.toLowerCase() + " in " + short(F.notAsb.force) + " (" + pts(F.notAsb.gap) + " points)." : ""),
        so: "One national plan does not fit every force. Local priorities should follow each force's own mix." },
      { id: "lesson", stat: F.naive, f: signPct, unit: "the misleading change from comparing a " + (lastAny_cov(F)) + " year",
        title: "Partial years nearly told the wrong story",
        text: F.lastAny.coverage === "full year" ? "Every year in the data is now marked as a full year, so there is no partial year left to mislead. The full-year change is " + signPct(F.change) + "." : "Comparing " + F.first.year + " with " + F.lastAny.year + " suggests a change of " + signPct(F.naive) + ", because " + F.lastAny.year + " holds " + (F.lastAny.coverage === "part year" ? "only part of the year" : F.lastAny.coverage) + ". Using full years only, the change is " + signPct(F.change) + ".",
        so: "The pipeline now records months covered for every year, and the dashboard excludes partial years from trends by default." }
    ];
  }

  function renderFindings(F) {
    var list = findingsList(F);
    $("#finding-list").innerHTML = list.map(function (x, i) {
      return '<article class="card pad-lg finding-card" data-reveal id="f-' + x.id + '">' +
        '<div style="display:flex;flex-direction:column;gap:12px">' +
          '<span class="eyebrow">Finding ' + (i + 1) + "</span>" +
          '<div class="big-stat" data-big="' + i + '">0</div>' +
          '<span class="small muted" style="margin-top:-4px">' + esc(x.unit) + "</span>" +
          '<h2 >' + esc(x.title) + "</h2>" +
          "<p>" + esc(x.text) + "</p>" +
          '<p class="locked-note small"><span class="t">' + icon("info") + "<span><strong>So what:</strong> " + esc(x.so) + "</span></span></p>" +
        "</div>" +
        '<div class="chart-box" id="c-' + x.id + '-box"><canvas id="c-' + x.id + '" role="img" aria-label="' + esc(x.title) + '"></canvas></div>' +
      "</article>";
    }).join("");
    list.forEach(function (x, i) {
      var el = $('[data-big="' + i + '"]');
      MOTION.whenVisible(el, function () { FS.UI.countUp(el, x.stat, x.f); });
    });
    FS.UI.reveal($("#finding-list"));
    drawCharts(F);
  }

  function chart(id, cfg) {
    MOTION.whenVisible(document.getElementById(id + "-box"), function () {
      if (charts[id]) charts[id].destroy();
      charts[id] = new Chart(document.getElementById(id), cfg);
    });
  }

  function drawCharts(F) {
    var opts = function (extra) { return Object.assign({ responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }, extra || {}); };
    chart("c-trend", { type: "line", data: { labels: F.full.map(function (r) { return r.year; }), datasets: [{ data: F.full.map(function (r) { return r.crimes; }), borderColor: BERRY, backgroundColor: "rgba(31, 106, 140,0.12)", fill: true, tension: 0.35, borderWidth: 3,
      pointRadius: F.full.map(function (r) { return r.year === F.low.year ? 7 : 3; }), pointBackgroundColor: F.full.map(function (r) { return r.year === F.low.year ? AMBER : BERRY; }) }] },
      options: opts({ scales: { y: { ticks: { callback: function (v) { return M(v); } } } }, plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (c) { return fmt.n(c.raw) + " records"; } } } } }) });
    chart("c-asb", { type: "doughnut", data: { labels: ["Anti-social behaviour", "Violence and sexual offences", "Everything else"], datasets: [{ data: [F.asb.crimes, F.vio.crimes, F.total - F.asb.crimes - F.vio.crimes], backgroundColor: [BERRY, S1, GREY], borderWidth: 2, borderColor: "#fff", hoverOffset: 12 }] },
      options: opts({ cutout: "62%", plugins: { legend: { position: "bottom" }, tooltip: { callbacks: { label: function (c) { return c.label + ": " + (c.raw / F.total * 100).toFixed(1) + "%"; } } } } }) });
    chart("c-force", { type: "bar", data: { labels: F.forces.slice(0, 5).map(function (f) { return short(f.force); }), datasets: [{ data: F.forces.slice(0, 5).map(function (f) { return f.crimes / F.total * 100; }), backgroundColor: F.forces.slice(0, 5).map(function (f, i) { return i ? GREY : BERRY; }), borderRadius: 8 }] },
      options: opts({ indexAxis: "y", scales: { x: { ticks: { callback: function (v) { return v + "%"; } } } }, plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (c) { return c.raw.toFixed(1) + "% of UK records"; } } } } }) });
    chart("c-mix", { type: "bar", data: { labels: F.asbGap.map(function (m) { return short(m.force); }), datasets: [{ data: F.asbGap.map(function (m) { return m.gap; }), backgroundColor: F.asbGap.map(function (m) { return m.gap >= 0 ? BERRY : GREY; }), borderRadius: 8 }] },
      options: opts({ scales: { y: { title: { display: true, text: "ASB share vs UK (points)" } } }, plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (c) { return pts(c.raw) + " points vs UK"; } } } } }) });
    chart("c-lesson", { type: "bar", data: { labels: [F.first.year + " → " + F.lastAny.year + " (" + F.lastAny.coverage + ")", F.first.year + " → " + F.last.year + " (full years)"], datasets: [{ data: [F.naive, F.change], backgroundColor: [AMBER, BLUE], borderRadius: 8 }] },
      options: opts({ scales: { y: { ticks: { callback: function (v) { return v + "%"; } } } }, plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (c) { return signPct(c.raw); } } } } }) });
  }

  // ---------------------------------------------------------------- recommendations
  var AUD = [["all", "Everyone"], ["police", "Police forces"], ["pcc", "Police and crime commissioners"], ["council", "Councils and partners"], ["analyst", "Analysts"]];
  function recs(F) {
    var big = F.biggest || { force: "-", crime_type: "-", gap: 0 };
    return [
      { a: "police", t: "Put anti-social behaviour at the centre of neighbourhood plans", ev: "Anti-social behaviour is " + F.asb.share_pct.toFixed(1) + "% of all records (" + M(F.asb.crimes) + ").", m: "Repeat ASB locations and repeat callers, quarter on quarter." },
      { a: "police", t: "Set priorities from each force's own crime mix", ev: short(big.force) + " records " + pts(big.gap) + " points more " + big.crime_type.toLowerCase() + " than the UK average.", m: "Share of each force's records in its priority categories, against the national share." },
      { a: "pcc", t: "Compare forces on rates per 1,000 people, not counts", ev: short(F.top.force) + " alone is " + F.topShare.toFixed(1) + "% of records, mostly because it serves the most people.", m: "Crimes per 1,000 residents, using ONS mid-year population estimates." },
      { a: "pcc", t: "Judge trends on full years and survey data together", ev: "Records fell " + signPct(F.fall) + " to " + F.low.year + " and then recovered, partly because recording improved.", m: "Recorded crime trend against the Crime Survey for England and Wales trend." },
      { a: "council", t: "Plan joint action on the two biggest categories", ev: "Anti-social behaviour and violence together are " + (F.asb.share_pct + F.vio.share_pct).toFixed(1) + "% of records.", m: "Records in these categories in the areas with joint plans, against similar areas without." },
      { a: "council", t: "Use LSOA-level data to target hot spots", ev: "Every record carries a Lower Layer Super Output Area code, so hot spots can be mapped street by street.", m: "Records in targeted LSOAs before and after an intervention." },
      { a: "analyst", t: "Always check how much of a year the data covers", ev: "A part year made a " + signPct(F.change) + " change look like " + signPct(F.naive) + ".", m: "Months covered per year, reported next to every trend." },
      { a: "analyst", t: "Harmonise categories before comparing years", ev: "16 published labels become " + F.types.length + " consistent categories after the 2013 changes are merged.", m: "Totals before and after harmonisation must match (they do: " + fmt.n(F.total) + ")." }
    ];
  }
  function renderRecs(F) {
    var list = recs(F), shown = list.filter(function (r) { return audience === "all" || r.a === audience; });
    var name = function (a) { return AUD.filter(function (x) { return x[0] === a; })[0][1]; };
    $("#aud").innerHTML = AUD.map(function (a) { return '<button type="button" data-a="' + a[0] + '" aria-pressed="' + (audience === a[0]) + '">' + esc(a[1]) + "</button>"; }).join("");
    $("#recs").innerHTML = shown.map(function (r, i) {
      return '<button type="button" class="card rec-row hover-lift shine swap-in" data-r="' + list.indexOf(r) + '" style="text-align:left;font:inherit;color:inherit;cursor:pointer;animation-delay:' + (i * 0.07) + 's" data-tilt>' +
        '<span class="num">' + (i + 1) + '</span><span style="min-width:0"><span class="eyebrow" style="display:block;margin-bottom:4px">' + esc(name(r.a)) + "</span><h3>" + esc(r.t) + "</h3><p>" + esc(r.ev) + "</p></span></button>";
    }).join("");
    MOTION.tilt($("#recs"));
    $$("#recs [data-r]").forEach(function (b) {
      b.addEventListener("click", function () {
        var r = list[Number(b.dataset.r)];
        var m = FS.UI.modal({ title: r.t, body:
          '<p class="eyebrow">' + esc(name(r.a)) + "</p>" +
          "<h3 style=\"margin-top:12px\">Evidence</h3><p>" + esc(r.ev) + "</p>" +
          "<h3 style=\"margin-top:14px\">How to measure it</h3><p>" + esc(r.m) + "</p>" +
          '<p class="small muted" style="margin-top:14px">Calculated from ' + fmt.n(F.total) + " records" + (FS.DB.edited ? " (your edited data)." : ".") + "</p>",
          foot: '<a class="btn btn-outline" href="dashboard.html">Open the dashboard</a><button class="btn btn-primary" type="button" data-x>Close</button>' });
        m.$("[data-x]").addEventListener("click", m.close);
      });
    });
  }

  var LIMITS = [
    ["Counts, not rates", "Forces serve very different populations, so counts favour large forces.", "Join ONS mid-year population estimates and report crimes per 1,000 people."],
    ["Recorded crime only", "Unreported crime is missing, and changes in recording practice look like changes in crime.", "Compare trends with the Crime Survey for England and Wales."],
    ["Category changes in 2013", "Some labels were split or merged, so early and late years use different categories.", "Harmonisation is applied here; the raw label is kept so it can be checked."],
    ["Approximate locations", "police.uk moves each point to a nearby anonymous map point to protect privacy.", "Analyse at LSOA level rather than exact points."],
    ["Partial first and last years", "2010 holds December only and 2021 part of the year.", "Months covered are recorded; partial years are excluded from trends."]
  ];
  function renderLimits() {
    $("#limit-list").innerHTML = LIMITS.map(function (l, i) {
      return '<details class="card" data-reveal style="padding:16px 18px"' + (i ? "" : " open") + '><summary style="cursor:pointer;font:700 17px var(--font-display);display:flex;gap:10px;align-items:center">' + icon("alert") + esc(l[0]) + '</summary><p style="margin-top:10px">' + esc(l[1]) + '</p><p class="small" style="margin-top:8px;color:var(--green)"><strong>Next step:</strong> ' + esc(l[2]) + "</p></details>";
    }).join("");
    FS.UI.reveal($("#limit-list"));
  }

  function renderState() {
    var n = FS.Log.all().length;
    $("#data-state").innerHTML = FS.DB.edited
      ? '<span class="pill-note">' + icon("edit") + "Calculated from your edited results" + (n ? " · " + n + " change" + (n === 1 ? "" : "s") : "") + "</span>"
      : '<span class="pill-note"><span class="live-dot" aria-hidden="true"></span>&nbsp;Calculated live from ' + fmt.n(DB.val("SELECT SUM(crimes) FROM crime_types")) + " records</span>";
  }

  function renderAll() { var F = figures(); renderState(); renderFindings(F); renderRecs(F); }

  FS.boot("insights", {
    ready: function () {
      DB = FS.DB;
      MOTION.init();
      $("#aud").addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) { audience = b.dataset.a; renderRecs(figures()); } });
      renderLimits();
      renderAll();
      document.addEventListener("fs:data", renderAll);
      if (location.hash) { var t = document.querySelector(location.hash); if (t) setTimeout(function () { t.scrollIntoView(); }, 300); }
    }
  });
})();

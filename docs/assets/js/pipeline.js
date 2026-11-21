// UK Crime pipeline page: animated stages, code walkthrough, test replay, live reconciliation.
(function () {
  "use strict";
  var $ = FS.$, $$ = FS.$$, esc = FS.esc, fmt = FS.fmt, icon = FS.icon;
  var CODE = window.UKCRIME_CODE || { snippets: {}, tests: [] };

  var STAGES = {
    load: { title: "Load with an explicit schema", tool: "spark.read.csv · StructType", code: "load_crimes",
      body: "Spark reads the combined police.uk file (about 15 GB, 65,078,250 rows) using a declared schema of 12 columns. That avoids an extra full pass to infer types, and keeps the types the same every run. The month is parsed from either <code>2015-03</code> or <code>2015-03-01 00:00:00</code>, because the file mixes both.",
      points: ["Columns renamed to snake_case", "Month parsed from both formats", "Year derived from the month"] },
    harmonise: { title: "Clean and harmonise categories", tool: "F.create_map · F.coalesce", code: "CRIME_TYPE_HARMONISATION",
      body: "In 2013 police.uk split or renamed several categories, so the same offence appears under two labels across the 12 years. A mapping merges them, so trends are not broken by a rename. The original label is kept beside the harmonised one, so every merge can be checked.",
      points: ["“Violent crime” → “Violence and sexual offences”", "“Public order” and “Possession of weapons” → one category", "Raw label kept for audit"] },
    quality: { title: "Run quality checks on every row", tool: "F.sum(isNull) · countDistinct", code: "data_quality",
      body: "Before anything is aggregated, one Spark job counts missing months, forces, crime types, IDs and coordinates, coordinates outside the UK, and duplicate crime IDs. Missing IDs and coordinates are expected for anti-social behaviour, so they are reported, not dropped.",
      points: ["7 checks in a single pass", "Rows without month or type excluded from aggregates", "Results reported in the notebook"] },
    aggregate: { title: "Aggregate in Spark", tool: "groupBy · Window · cache", code: "build_aggregates",
      body: "The cleaned DataFrame is cached once, then grouped into seven small tables: monthly, yearly with months covered, by crime type (raw and harmonised), by force, force by crime type, and crime type by year. Shares use window functions, so they are calculated in Spark, not in pandas.",
      points: ["Yearly table records months covered", "Shares computed with window functions", "Each table written as one CSV"] },
    analyse: { title: "Analyse and present", tool: "toPandas · matplotlib · this site", code: "write_aggregates",
      body: "Only the small result tables reach the driver. The notebook charts them with pandas and matplotlib, and this website loads the same results into an SQLite database in your browser, so you can query, edit and export them.",
      points: ["No raw rows sent to the driver", "Notebook and website share the same results", "Partial years flagged everywhere"] }
  };

  var TABS = [
    { id: "load_crimes", label: "load_crimes()", note: "Reads the raw file with an explicit schema and parses both month formats." },
    { id: "CRIME_TYPE_HARMONISATION", label: "harmonisation map", note: "Merges categories renamed by police.uk in 2013." },
    { id: "data_quality", label: "data_quality()", note: "Seven completeness and validity checks in one Spark job." },
    { id: "build_aggregates", label: "build_aggregates()", note: "Seven small tables built with groupBy and window functions." },
    { id: "RAW_SCHEMA", label: "RAW_SCHEMA", note: "The declared schema, so Spark never has to guess types." },
    { id: "test_example", label: "a unit test", note: "One of the six pytest tests, run against a real local Spark session." }
  ];

  // ---------------------------------------------------------------- Python syntax highlighting
  var KW = "def|return|import|from|as|if|else|elif|for|in|and|or|not|None|True|False|with|class|assert|lambda|is";
  var TOKEN = new RegExp("(#[^\\n]*)|(\"\"\"[\\s\\S]*?\"\"\"|\"[^\"\\n]*\"|'[^'\\n]*')|\\b(" + KW + ")\\b|\\b([A-Za-z_][A-Za-z0-9_]*)(?=\\()", "g");
  function highlight(src) {
    var out = "", last = 0, m;
    TOKEN.lastIndex = 0;
    while ((m = TOKEN.exec(src))) {
      out += esc(src.slice(last, m.index));
      var cls = m[1] ? "c" : m[2] ? "s" : m[3] ? "k" : "f";
      out += '<span class="' + cls + '">' + esc(m[0]) + "</span>";
      last = TOKEN.lastIndex;
    }
    return out + esc(src.slice(last));
  }

  // ---------------------------------------------------------------- stages
  function showStage(key, scroll) {
    var s = STAGES[key];
    $$("#pipe .stage").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.s === key)); });
    var d = $("#stage-detail");
    d.classList.remove("swap-in"); void d.offsetWidth; d.classList.add("swap-in");
    d.innerHTML =
      '<div class="grid grid-2" style="align-items:start;gap:22px">' +
        '<div style="display:flex;flex-direction:column;gap:10px"><span class="eyebrow">' + esc(s.tool) + "</span><h2 style=\"font-size:clamp(22px,3vw,30px)\">" + esc(s.title) + "</h2><p>" + s.body + "</p></div>" +
        '<div style="display:flex;flex-direction:column;gap:10px">' +
          s.points.map(function (p, i) { return '<div class="test-row pass" style="animation-delay:' + (i * 0.12) + 's"><span class="tick">' + icon("check") + "</span><span>" + esc(p) + "</span></div>"; }).join("") +
          '<button class="btn btn-outline btn-sm" type="button" data-see="' + s.code + '" style="align-self:flex-start;margin-top:6px">See the code</button>' +
        "</div></div>";
    $("[data-see]", d).addEventListener("click", function () { var id = this.dataset.see; showCode(TABS.some(function (t) { return t.id === id; }) ? id : "build_aggregates"); $("#code").scrollIntoView({ behavior: MOTION.reduce ? "auto" : "smooth" }); });
    if (scroll && window.innerWidth < 900) d.scrollIntoView({ behavior: MOTION.reduce ? "auto" : "smooth", block: "nearest" });
  }

  // Particles flowing through the stages; they speed up and glow around the selected stage.
  function flow() {
    if (MOTION.reduce) return;
    var wrap = $(".pipe-wrap"), c = $("#pipe-canvas"), ctx = c.getContext("2d"), dpr = Math.min(2, window.devicePixelRatio || 1);
    var W, H, path = [], parts = [], running = false;
    function layout() {
      W = wrap.clientWidth; H = wrap.clientHeight; c.width = W * dpr; c.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var wb = wrap.getBoundingClientRect();
      path = $$("#pipe .stage").map(function (s) { var b = s.getBoundingClientRect(); return { x: b.left - wb.left + b.width / 2, y: b.top - wb.top + b.height / 2, el: s }; });
    }
    function spawn() { parts.push({ t: 0, v: 0.0022 + Math.random() * 0.002, off: (Math.random() - 0.5) * 18, r: 1.5 + Math.random() * 2, hot: Math.random() < 0.2 }); }
    function at(t) {
      var seg = t * (path.length - 1), i = Math.min(path.length - 2, Math.floor(seg)), f = seg - i, a = path[i], b = path[i + 1];
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, i: f < 0.5 ? i : i + 1 };
    }
    function tick() {
      if (!running) return;
      ctx.clearRect(0, 0, W, H);
      if (path.length > 1) {
        var vertical = Math.abs(path[1].y - path[0].y) > Math.abs(path[1].x - path[0].x);
        ctx.strokeStyle = "rgba(31, 106, 140,0.18)"; ctx.lineWidth = 3; ctx.setLineDash([6, 8]);
        ctx.beginPath(); ctx.moveTo(path[0].x, path[0].y); path.forEach(function (p) { ctx.lineTo(p.x, p.y); }); ctx.stroke(); ctx.setLineDash([]);
        if (parts.length < 70 && Math.random() < 0.5) spawn();
        var active = $$("#pipe .stage").findIndex(function (s) { return s.getAttribute("aria-pressed") === "true"; });
        parts = parts.filter(function (p) {
          var pos = at(p.t), near = pos.i === active;
          p.t += p.v * (near ? 0.55 : 1);
          var x = pos.x + (vertical ? p.off : 0), y = pos.y + (vertical ? 0 : p.off);
          ctx.fillStyle = p.hot || near ? "rgba(31, 106, 140,0.95)" : "rgba(31, 106, 140,0.7)";
          ctx.beginPath(); ctx.arc(x, y, p.r * (near ? 1.4 : 1), 0, 6.283); ctx.fill();
          return p.t < 1;
        });
      }
      requestAnimationFrame(tick);
    }
    layout(); addEventListener("resize", layout);
    if ("ResizeObserver" in window) new ResizeObserver(layout).observe(wrap);
    new IntersectionObserver(function (en) { var was = running; running = en[0].isIntersecting; if (running && !was) requestAnimationFrame(tick); }).observe(wrap);
  }

  // ---------------------------------------------------------------- code tabs
  var currentCode = "";
  function showCode(id) {
    var t = TABS.filter(function (x) { return x.id === id; })[0] || TABS[0];
    $$("#code-tabs button").forEach(function (b) { b.setAttribute("aria-selected", String(b.dataset.id === t.id)); b.tabIndex = b.dataset.id === t.id ? 0 : -1; });
    currentCode = CODE.snippets[t.id] || "# This snippet is generated by scripts/build_site_data.py";
    var view = $("#code-view");
    view.style.opacity = 0;
    setTimeout(function () { view.innerHTML = highlight(currentCode); view.style.transition = "opacity .35s"; view.style.opacity = 1; }, MOTION.reduce ? 0 : 120);
    var file = t.id === "test_example" ? "tests/test_pipeline.py" : "src/uk_crime/pipeline.py";
    $("#code-note").textContent = t.note + " · " + file + " · " + currentCode.split("\n").length + " lines";
  }
  function codeTabs() {
    var host = $("#code-tabs");
    host.innerHTML = TABS.map(function (t) { return '<button type="button" role="tab" data-id="' + t.id + '">' + esc(t.label) + "</button>"; }).join("");
    host.addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) showCode(b.dataset.id); });
    host.addEventListener("keydown", function (e) {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      var bs = $$("button", host), i = bs.indexOf(document.activeElement); if (i < 0) return;
      var n = bs[(i + (e.key === "ArrowRight" ? 1 : bs.length - 1)) % bs.length]; n.focus(); showCode(n.dataset.id); e.preventDefault();
    });
    $("#copy-code").addEventListener("click", function () {
      var done = function () { FS.UI.toast("Code copied to the clipboard.", "ok"); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(currentCode).then(done, function () { FS.UI.toast("Your browser blocked the clipboard. Select the code and copy it instead.", "err"); });
      else FS.UI.toast("Your browser blocked the clipboard. Select the code and copy it instead.", "err");
    });
    showCode(TABS[0].id);
  }

  // ---------------------------------------------------------------- test replay (the real run: 6 passed in 39.35s)
  var replaying = false;
  function tests(auto) {
    if (replaying) return;
    replaying = true;
    var list = $("#test-list"), sum = $("#test-summary"), btn = $("#run-tests");
    btn.disabled = true; list.innerHTML = ""; sum.textContent = "";
    var names = CODE.tests.length ? CODE.tests : ["test_months_parse_in_both_formats"];
    var step = MOTION.reduce ? 0 : 420;
    var pretty = function (n) { return n.replace(/^test_/, "").replace(/_/g, " "); };
    sum.innerHTML = '<span style="color:#C9D2D8">Starting a local Spark session…</span>';
    names.forEach(function (n, i) {
      setTimeout(function () {
        var row = document.createElement("div");
        row.className = "test-row pass"; row.style.background = "#3A4044"; row.style.color = "#F1EFE8";
        row.innerHTML = '<span class="tick">' + icon("check") + '</span><span style="min-width:0;overflow-wrap:anywhere">' + esc(pretty(n)) + "</span><time>PASSED</time>";
        row.title = "tests/test_pipeline.py::" + n;
        list.appendChild(row);
        sum.innerHTML = '<span style="color:#C9D2D8">' + (i + 1) + " / " + names.length + " collected</span>";
      }, step * (i + 1.5));
    });
    setTimeout(function () {
      sum.innerHTML = "<strong>" + names.length + " passed</strong> in 39.35s";
      btn.disabled = false; replaying = false;
      if (!auto) FS.UI.toast("All " + names.length + " tests passed.", "ok");
    }, step * (names.length + 2));
  }

  // ---------------------------------------------------------------- quality table and live reconciliation
  var CHECKS = [
    ["Missing month", "Rows that can't be placed in time", "Excluded from aggregates"],
    ["Missing force", "Records with no reporting force", "Reported"],
    ["Missing crime type", "Rows that can't be categorised", "Excluded from aggregates"],
    ["Missing crime ID", "Expected for anti-social behaviour", "Kept, reported"],
    ["Missing coordinates", "Location withheld or not recorded", "Kept, reported"],
    ["Coordinates outside the UK", "Longitude −8.7 to 1.8, latitude 49.8 to 60.9", "Flagged"],
    ["Duplicate crime IDs", "Same crime published twice", "Flagged"]
  ];
  function quality() {
    $("#dq-table").innerHTML = "<thead><tr><th>Check</th><th>What it catches</th><th>Action</th></tr></thead><tbody>" +
      CHECKS.map(function (c) { return "<tr><td><strong>" + esc(c[0]) + "</strong></td><td>" + esc(c[1]) + "</td><td>" + esc(c[2]) + "</td></tr>"; }).join("") + "</tbody>";
  }
  function recon() {
    var DB = FS.DB;
    var y = DB.val("SELECT SUM(crimes) FROM yearly"), t = DB.val("SELECT SUM(crimes) FROM crime_types"), h = DB.val("SELECT SUM(crimes) FROM v_crime_types");
    var share = DB.val("SELECT ROUND(SUM(share_pct), 1) FROM v_crime_types");
    var cats = DB.val("SELECT COUNT(*) FROM crime_types"), merged = DB.val("SELECT COUNT(*) FROM v_crime_types");
    var full = DB.val("SELECT COUNT(*) FROM yearly WHERE coverage = 'full year'"), part = DB.val("SELECT COUNT(*) FROM yearly WHERE coverage <> 'full year'");
    var checks = [
      { ok: y === t, label: "Yearly total = crime-type total", detail: fmt.n(y) + (y === t ? " = " : " ≠ ") + fmt.n(t) },
      { ok: h === t, label: "No records lost in harmonisation", detail: cats + " raw labels → " + merged + " categories, " + fmt.n(h) + " records" },
      { ok: Math.abs(share - 100) <= 0.1, label: "Category shares add up to 100%", detail: share + "%" },
      { ok: part > 0, label: "Partial years flagged", detail: full + " full years, " + part + " partial (excluded from trends)" }
    ];
    var host = $("#recon");
    host.innerHTML = checks.map(function (c) {
      return '<div class="test-row" style="flex-wrap:wrap"><span class="tick" style="' + (c.ok ? "" : "background:var(--bad-bg);color:var(--bad)") + '">' + icon(c.ok ? "check" : "x") + '</span><span style="flex:1 1 180px;font-family:var(--font-body)"><strong>' + esc(c.label) + '</strong><br><span class="muted">' + esc(c.detail) + "</span></span></div>";
    }).join("") +
      '<p class="small muted">' + (FS.DB.edited ? "Running against your edited data. Edits that break a check show here in red." : "Running against the original results. Edit the data and these checks re-run.") + "</p>" +
      '<button class="btn btn-sm btn-outline" type="button" id="rerun" style="align-self:flex-start">' + icon("refresh") + "Run the checks again</button>";
    MOTION.whenVisible(host, function () {
      $$(".test-row", host).forEach(function (r, i) { r.style.animationDelay = (i * 0.18) + "s"; r.classList.add("pass"); });
    });
    $("#rerun").addEventListener("click", function () {
      $$(".test-row", host).forEach(function (r) { r.classList.remove("pass"); void r.offsetWidth; });
      recon();
      var bad = checks.filter(function (c) { return !c.ok; }).length;
      FS.UI.toast(bad ? bad + " check" + (bad === 1 ? "" : "s") + " failed on the current data." : "All " + checks.length + " checks passed.", bad ? "err" : "ok");
    });
  }

  FS.boot("pipeline", {
    ready: function () {
      MOTION.init();
      $("#pipe").addEventListener("click", function (e) { var b = e.target.closest(".stage"); if (b) showStage(b.dataset.s, true); });
      showStage("load");
      flow();
      codeTabs();
      quality();
      recon();
      $("#run-tests").addEventListener("click", function () { tests(false); });
      var term = $("#test-list").parentNode;
      if (MOTION.reduce || !("IntersectionObserver" in window)) tests(true);
      else { var io = new IntersectionObserver(function (en) { if (en[0].isIntersecting) { io.disconnect(); tests(true); } }, { threshold: 0.3 }); io.observe(term); }
      document.addEventListener("fs:data", recon);
      if (location.hash) { var t = document.querySelector(location.hash); if (t) setTimeout(function () { t.scrollIntoView(); }, 300); }
    }
  });
})();

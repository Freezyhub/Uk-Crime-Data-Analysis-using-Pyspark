// UK Crime data page: approved editing of the results, change log, exports and table browser.
(function () {
  "use strict";
  var $ = FS.$, $$ = FS.$$, esc = FS.esc, fmt = FS.fmt, icon = FS.icon;
  var DB, PAGE = 25, tab = "yearly";
  var state = { table: "yearly", sort: null, dir: 1, page: 0, q: "" };

  var TABLES = [
    { name: "yearly", about: "Records per year, and how much of the year the data covers." },
    { name: "crime_types", about: "Records per crime type, with the label as published and the harmonised category." },
    { name: "forces", about: "Total records for the five largest forces, and anti-social behaviour records for the twenty largest." },
    { name: "force_crime_types", about: "The five most common crime types in each of the five largest forces." }
  ];
  var VIEWS = [
    { name: "v_full_years", about: "Full years only, with the change on the year before." },
    { name: "v_crime_types", about: "Harmonised categories with their share of all records." },
    { name: "v_force_mix", about: "Each force's share of a crime type against the national share." }
  ];
  var DICT = {
    year: "Calendar year of the record's month.", crimes: "Number of records.", coverage: "full year, December only (2010) or part year (2021).",
    crime_type_raw: "Crime type exactly as police.uk published it.", crime_type: "Harmonised category, merging the labels police.uk renamed in 2013.",
    force: "Police force that reported the record.", asb_crimes: "Anti-social behaviour records (kept for the 20 largest forces).",
    change_pct: "Percentage change on the previous full year.", share_pct: "Share of all records, in percent.",
    share_of_force_pct: "This crime type's share of the force's records.", share_of_uk_pct: "The same crime type's share of all UK records."
  };

  function canEdit() { return FS.Access.granted(); }
  function needAccess() { FS.UI.toast("Changing the results needs approval. Send a quick request and you'll get a personal link.", "info"); FS.requestAccessModal(); }
  function count(t) { return DB.val("SELECT COUNT(*) FROM " + t); }
  function columns(t) { return DB.rows("PRAGMA table_info(" + t + ")").map(function (c) { return c.name; }); }
  function allRows(t) { var r = DB.exec("SELECT * FROM " + t); return { columns: r.columns, values: r.values }; }
  var signPct = function (v) { return (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(1) + "%"; };

  // ---------------------------------------------------------------- header and access
  function renderSource() {
    var n = FS.Log.all().length;
    $("#data-source").innerHTML = DB.edited
      ? '<span class="pill-note">' + icon("edit") + "Includes your edits" + (n ? " · " + n + " change" + (n === 1 ? "" : "s") : "") + '</span><button class="btn btn-sm btn-ghost-light" type="button" data-reset>' + icon("refresh") + "Reset to original data</button>"
      : '<span class="pill-note">' + icon("database") + "Original results · " + fmt.n(DB.val("SELECT SUM(crimes) FROM yearly")) + " records in " + (TABLES.length + VIEWS.length) + " tables and views</span>";
    var r = $("#data-source [data-reset]"); if (r) r.addEventListener("click", resetAll);
  }
  function resetAll() {
    FS.UI.confirm("Reset to the original data?", "This removes every change made to the results in this browser.", "Reset data", true).then(function (ok) { if (ok) { DB.reset(); FS.UI.toast("Data reset to the original Spark results.", "ok"); } });
  }
  function renderAccess() {
    var a = FS.Access.current, html;
    if (canEdit()) {
      html = '<div class="locked-note granted-note"><div class="t">' + icon("unlock") + "<div><strong>Editing is unlocked for " + esc(a.name || a.email) + '</strong><div class="small">Access until ' + fmt.date(new Date(a.exp).toISOString()) + ". Changes are saved in this browser and appear on the dashboard, insights and quality checks immediately.</div></div></div>" +
        '<a class="btn btn-sm btn-outline" href="dashboard.html">' + icon("chart") + "See the dashboard</a></div>";
    } else {
      var pending = FS.store(FS.CONFIG.storage.request);
      html = '<div class="locked-note"><div class="t">' + icon("lock") + "<div><strong>View only.</strong> " +
        (pending ? "Your request from " + fmt.date(new Date(pending.at).toISOString()) + " is waiting for approval. Check your email for the access link." : "To correct a figure or add a year, request access. The owner approves requests by email.") +
        '</div></div><div class="btn-row"><button class="btn btn-sm btn-amber" type="button" data-req>' + icon("mail") + (pending ? "Send another request" : "Request edit access") + '</button><button class="btn btn-sm btn-outline" type="button" data-code>' + icon("key") + "I have an access link</button></div></div>";
    }
    $("#access-panel").innerHTML = html;
    var r = $("#access-panel [data-req]"), c = $("#access-panel [data-code]");
    if (r) r.addEventListener("click", FS.requestAccessModal);
    if (c) c.addEventListener("click", FS.enterCodeModal);
  }

  // ---------------------------------------------------------------- what an edit changes
  function trend() {
    var f = DB.rows("SELECT year, crimes FROM yearly WHERE coverage = 'full year' ORDER BY year");
    return f.length > 1 ? { a: f[0], b: f[f.length - 1], pct: (f[f.length - 1].crimes / f[0].crimes - 1) * 100 } : null;
  }
  // Run a change inside a transaction, measure, then roll it back.
  function whatIf(apply) {
    var before = { t: trend(), y: DB.val("SELECT SUM(crimes) FROM yearly"), c: DB.val("SELECT SUM(crimes) FROM crime_types"), asb: DB.val("SELECT share_pct FROM v_crime_types WHERE crime_type = 'Anti-social behaviour'"), cats: DB.val("SELECT COUNT(*) FROM v_crime_types") };
    var after;
    DB.db.exec("SAVEPOINT what_if");
    try { apply(); after = { t: trend(), y: DB.val("SELECT SUM(crimes) FROM yearly"), c: DB.val("SELECT SUM(crimes) FROM crime_types"), asb: DB.val("SELECT share_pct FROM v_crime_types WHERE crime_type = 'Anti-social behaviour'"), cats: DB.val("SELECT COUNT(*) FROM v_crime_types") }; }
    catch (e) { after = { error: e.message }; }
    DB.db.exec("ROLLBACK TO what_if"); DB.db.exec("RELEASE what_if");
    return { before: before, after: after };
  }
  function impactHtml(w) {
    if (w.after.error) return '<p class="locked-note small"><span class="t">' + icon("alert") + "<span>This change would be rejected: " + esc(w.after.error.replace(/^.*constraint failed: /i, "")) + "</span></span></p>";
    var rows = [], B = w.before, A = w.after;
    if (B.t && A.t) rows.push(["Full-year trend", B.t.a.year + "→" + B.t.b.year + " " + signPct(B.t.pct), A.t.a.year + "→" + A.t.b.year + " " + signPct(A.t.pct)]);
    rows.push(["Anti-social behaviour share", (B.asb || 0).toFixed(2) + "%", (A.asb || 0).toFixed(2) + "%"]);
    rows.push(["Harmonised categories", B.cats, A.cats]);
    var gap = A.y - A.c;
    var html = '<table class="data" style="margin-top:4px"><thead><tr><th>Measure</th><th class="num">Now</th><th class="num">After saving</th></tr></thead><tbody>' +
      rows.map(function (r) { var ch = String(r[1]) !== String(r[2]); return "<tr><td>" + r[0] + '</td><td class="num">' + esc(r[1]) + '</td><td class="num"' + (ch ? ' style="color:var(--green);font-weight:700"' : "") + ">" + esc(r[2]) + "</td></tr>"; }).join("") + "</tbody></table>";
    html += gap === 0
      ? '<p class="small" style="margin-top:10px;color:var(--good)">' + icon("check") + " Yearly and crime-type totals still reconcile (" + fmt.n(A.y) + ").</p>"
      : '<p class="locked-note small" style="margin-top:10px"><span class="t">' + icon("alert") + "<span>Yearly total (" + fmt.n(A.y) + ") and crime-type total (" + fmt.n(A.c) + ") would differ by " + fmt.n(Math.abs(gap)) + ". You can still save it, and the Pipeline page's reconciliation check will flag it.</span></span></p>";
    return html;
  }

  // ---------------------------------------------------------------- one edit form for every table
  function editForm(o) {
    if (!canEdit()) return needAccess();
    var m = FS.UI.modal({
      title: o.title, subtitle: o.subtitle,
      body: '<form id="ed-form" novalidate><div class="form-grid">' + o.fields.map(function (f) {
        var input = f.options
          ? '<select class="select" id="ed-' + f.id + '"' + (f.readonly ? " disabled" : "") + ">" + f.options.map(function (op) { return '<option value="' + esc(op) + '"' + (String(op) === String(o.values[f.id]) ? " selected" : "") + ">" + esc(op) + "</option>"; }).join("") + "</select>"
          : '<input class="input num" type="number" min="' + (f.min || 0) + '"' + (f.max ? ' max="' + f.max + '"' : "") + ' step="1" id="ed-' + f.id + '" value="' + (o.values[f.id] == null ? "" : o.values[f.id]) + '"' + (f.readonly ? " readonly" : "") + (f.nullable ? ' placeholder="Not recorded"' : "") + ">";
        return '<div class="field"><label for="ed-' + f.id + '">' + esc(f.label) + "</label>" + input + (f.help ? '<span class="help">' + esc(f.help) + "</span>" : "") + '<span class="err-msg" id="er-' + f.id + '" hidden></span></div>';
      }).join("") + '</div><h3 style="margin:18px 0 6px;font-size:16px">Effect of this change</h3><div id="ed-impact" aria-live="polite"></div></form>',
      foot: (o.del ? '<button class="btn btn-danger" type="button" data-del style="margin-right:auto">' + icon("trash") + "Delete</button>" : "") + '<button class="btn" type="button" data-x>Cancel</button><button class="btn btn-primary" type="button" data-save>' + icon("check") + "Save change</button>"
    });
    var read = function () {
      var v = {}, errs = {};
      o.fields.forEach(function (f) {
        var el = m.$("#ed-" + f.id), raw = el.value.trim();
        if (f.options) { v[f.id] = raw; return; }
        if (raw === "" && f.nullable) { v[f.id] = null; return; }
        var n = Number(raw);
        if (raw === "" || !Number.isInteger(n)) errs[f.id] = "Enter a whole number.";
        else if (n < (f.min || 0) || (f.max && n > f.max)) errs[f.id] = "Must be between " + fmt.n(f.min || 0) + " and " + fmt.n(f.max || 1e12) + ".";
        v[f.id] = n;
      });
      var extra = o.validate ? o.validate(v) : null; if (extra) Object.keys(extra).forEach(function (k) { errs[k] = extra[k]; });
      return { v: v, errs: errs };
    };
    var show = function (errs) { o.fields.forEach(function (f) { var e = m.$("#er-" + f.id); e.hidden = !errs[f.id]; e.textContent = errs[f.id] || ""; m.$("#ed-" + f.id).setAttribute("aria-invalid", String(!!errs[f.id])); }); };
    var preview = function () {
      var r = read();
      m.$("#ed-impact").innerHTML = Object.keys(r.errs).length ? '<p class="small muted">Fix the highlighted field to see the effect.</p>' : impactHtml(whatIf(function () { o.apply(r.v); }));
      show(r.errs);
    };
    m.$("#ed-form").addEventListener("input", preview);
    m.$("#ed-form").addEventListener("submit", function (e) { e.preventDefault(); });
    m.$("[data-x]").addEventListener("click", m.close);
    m.$("[data-save]").addEventListener("click", function () {
      var r = read(); show(r.errs);
      if (Object.keys(r.errs).length) { FS.UI.toast("Please fix the highlighted field.", "err"); return; }
      try { DB.tx(function () { o.apply(r.v); }); }
      catch (err) { FS.UI.toast("That change was rejected by the database: " + err.message, "err"); return; }
      FS.Log.add(o.describe(r.v)); renderSource();
      m.close();
      setTimeout(function () { FS.UI.toast("Saved. The dashboard and insights now use the new figure.", "ok"); flash(o.key(r.v)); }, 280);
    });
    if (o.del) m.$("[data-del]").addEventListener("click", function () {
      m.close();
      setTimeout(function () {
        FS.UI.confirm(o.del.title, o.del.message, "Delete", true).then(function (ok) {
          if (!ok) return;
          DB.tx(o.del.run); FS.Log.add(o.del.log); renderSource(); FS.UI.toast("Deleted.", "ok");
        });
      }, 280);
    });
    preview();
  }
  function flash(key) {
    var row = document.querySelector('#edit-panel [data-key="' + CSS.escape(String(key)) + '"]');
    if (row) { row.classList.remove("row-flash"); void row.offsetWidth; row.classList.add("row-flash"); row.scrollIntoView({ block: "nearest", behavior: MOTION.reduce ? "auto" : "smooth" }); }
  }

  var COVERAGE = ["full year", "December only", "part year"];
  function editYear(year) {
    var isNew = year == null;
    var row = isNew ? { year: (DB.val("SELECT MAX(year) FROM yearly") || 2021) + 1, crimes: "", coverage: "full year" } : DB.one("SELECT * FROM yearly WHERE year = ?", [year]);
    var full = DB.rows("SELECT crimes FROM yearly WHERE coverage = 'full year'");
    var avg = full.length ? Math.round(full.reduce(function (a, r) { return a + r.crimes; }, 0) / full.length) : 0;
    editForm({
      title: isNew ? "Add a year" : "Correct " + year,
      subtitle: isNew ? "For example, a year the original run did not cover. The average full year has " + fmt.n(avg) + " records." : "Currently " + fmt.n(row.crimes) + " records, " + row.coverage + ".",
      values: row,
      fields: [
        { id: "year", label: "Year", min: 2010, max: 2030, readonly: !isNew },
        { id: "crimes", label: "Records", min: 0, max: 50000000, help: "Whole number of records for the year." },
        { id: "coverage", label: "Coverage", options: COVERAGE, help: "Only full years are used in trends." }
      ],
      validate: function (v) { return isNew && DB.val("SELECT COUNT(*) FROM yearly WHERE year = ?", [v.year]) ? { year: v.year + " already exists. Close this and click its row to correct it." } : null; },
      apply: function (v) { DB.run("INSERT OR REPLACE INTO yearly (year, crimes, coverage) VALUES (?, ?, ?)", [v.year, v.crimes, v.coverage]); },
      describe: function (v) { return (isNew ? "Added " + v.year + ": " : "Corrected " + v.year + ": " + fmt.n(row.crimes) + " → ") + fmt.n(v.crimes) + " records, " + v.coverage; },
      key: function (v) { return v.year; },
      del: isNew ? null : { title: "Delete " + year + "?", message: "The year is removed from the dashboard and every trend.", run: function () { DB.run("DELETE FROM yearly WHERE year = ?", [year]); }, log: "Deleted the year " + year }
    });
  }
  function editType(raw) {
    var row = DB.one("SELECT * FROM crime_types WHERE crime_type_raw = ?", [raw]);
    var cats = DB.rows("SELECT DISTINCT crime_type FROM crime_types ORDER BY crime_type").map(function (r) { return r.crime_type; });
    if (cats.indexOf(raw) < 0) cats.push(raw);
    editForm({
      title: "Correct " + raw, subtitle: "Currently " + fmt.n(row.crimes) + " records, counted as " + row.crime_type + ".",
      values: row,
      fields: [
        { id: "crimes", label: "Records", min: 0, max: 50000000 },
        { id: "crime_type", label: "Counted as (harmonised category)", options: cats, help: "Change this to merge or separate a category." }
      ],
      apply: function (v) { DB.run("UPDATE crime_types SET crimes = ?, crime_type = ? WHERE crime_type_raw = ?", [v.crimes, v.crime_type, raw]); },
      describe: function (v) { var p = []; if (v.crimes !== row.crimes) p.push(fmt.n(row.crimes) + " → " + fmt.n(v.crimes) + " records"); if (v.crime_type !== row.crime_type) p.push("now counted as " + v.crime_type); return "Corrected " + raw + ": " + (p.join(", ") || "no change"); },
      key: function () { return raw; }
    });
  }
  function editForce(force) {
    var row = DB.one("SELECT * FROM forces WHERE force = ?", [force]);
    editForm({
      title: "Correct " + force, subtitle: "Leave a box empty where the figure was not part of the results.",
      values: row,
      fields: [
        { id: "crimes", label: "All records", min: 0, max: 50000000, nullable: true, help: "Kept for the five largest forces." },
        { id: "asb_crimes", label: "Anti-social behaviour records", min: 0, max: 50000000, nullable: true }
      ],
      validate: function (v) { return v.crimes != null && v.asb_crimes != null && v.asb_crimes > v.crimes ? { asb_crimes: "Can't be more than all records." } : (v.crimes == null && DB.val("SELECT COUNT(*) FROM force_crime_types WHERE force = ?", [force]) ? { crimes: "This force has a crime mix, which needs its total." } : null); },
      apply: function (v) { DB.run("UPDATE forces SET crimes = ?, asb_crimes = ? WHERE force = ?", [v.crimes, v.asb_crimes, force]); },
      describe: function (v) { return "Corrected " + force + ": all records " + (v.crimes == null ? "not recorded" : fmt.n(v.crimes)) + ", ASB " + (v.asb_crimes == null ? "not recorded" : fmt.n(v.asb_crimes)); },
      key: function () { return force; }
    });
  }

  // ---------------------------------------------------------------- edit tabs
  function lockBtn(label) { return '<button class="icon-btn" type="button" data-edit aria-label="' + esc(label) + '">' + icon(canEdit() ? "edit" : "lock") + "</button>"; }
  function renderEdit() {
    $$("#edit-tabs button").forEach(function (b) { b.setAttribute("aria-selected", String(b.dataset.tab === tab)); });
    $("#add-year").hidden = tab !== "yearly";
    var p = $("#edit-panel"), html;
    p.classList.remove("swap-in"); void p.offsetWidth; p.classList.add("swap-in");
    if (tab === "yearly") {
      var rows = DB.rows("SELECT y.*, f.change_pct FROM yearly y LEFT JOIN v_full_years f ON f.year = y.year ORDER BY y.year");
      var max = Math.max.apply(null, rows.map(function (r) { return r.crimes; }).concat([1]));
      html = '<table class="data"><thead><tr><th>Year</th><th class="num">Records</th><th style="width:30%">Size</th><th>Coverage</th><th class="num">Change</th><th><span class="sr-only">Edit</span></th></tr></thead><tbody>' +
        rows.map(function (r) {
          var part = r.coverage !== "full year";
          return '<tr class="click-row" data-key="' + r.year + '"><td><strong>' + r.year + '</strong></td><td class="num">' + fmt.n(r.crimes) + '</td><td><span style="display:block;height:8px;border-radius:4px;background:' + (part ? "var(--amber)" : "var(--green)") + ";width:" + (r.crimes / max * 100).toFixed(1) + '%;transition:width .6s"></span></td><td>' + (part ? '<span class="pill warn">' + esc(r.coverage) + "</span>" : esc(r.coverage)) + '</td><td class="num">' + (r.change_pct == null ? '<span class="muted">–</span>' : signPct(r.change_pct)) + "</td><td>" + lockBtn("Correct " + r.year) + "</td></tr>";
        }).join("") + "</tbody></table>";
    } else if (tab === "types") {
      var t = DB.rows("SELECT c.*, ROUND(100.0 * c.crimes / (SELECT SUM(crimes) FROM crime_types), 2) AS share FROM crime_types c ORDER BY crimes DESC");
      html = '<table class="data"><thead><tr><th>Published label</th><th>Counted as</th><th class="num">Records</th><th class="num">Share</th><th><span class="sr-only">Edit</span></th></tr></thead><tbody>' +
        t.map(function (r) { return '<tr class="click-row" data-key="' + esc(r.crime_type_raw) + '"><td><strong>' + esc(r.crime_type_raw) + "</strong></td><td>" + (r.crime_type !== r.crime_type_raw ? '<span class="pill">' + esc(r.crime_type) + "</span>" : '<span class="muted">same</span>') + '</td><td class="num">' + fmt.n(r.crimes) + '</td><td class="num">' + r.share.toFixed(2) + "%</td><td>" + lockBtn("Correct " + r.crime_type_raw) + "</td></tr>"; }).join("") + "</tbody></table>";
    } else if (tab === "forces") {
      var f = DB.rows("SELECT *, CASE WHEN crimes > 0 AND asb_crimes IS NOT NULL THEN ROUND(100.0 * asb_crimes / crimes, 1) END AS asb_share FROM forces ORDER BY COALESCE(crimes, 0) DESC, asb_crimes DESC");
      html = '<table class="data"><thead><tr><th>Force</th><th class="num">All records</th><th class="num">ASB records</th><th class="num">ASB share</th><th><span class="sr-only">Edit</span></th></tr></thead><tbody>' +
        f.map(function (r) { var d = function (v) { return v == null ? '<span class="muted">–</span>' : fmt.n(v); }; return '<tr class="click-row" data-key="' + esc(r.force) + '"><td><strong>' + esc(r.force) + '</strong></td><td class="num">' + d(r.crimes) + '</td><td class="num">' + d(r.asb_crimes) + '</td><td class="num">' + (r.asb_share == null ? '<span class="muted">–</span>' : r.asb_share + "%") + "</td><td>" + lockBtn("Correct " + r.force) + "</td></tr>"; }).join("") + "</tbody></table>";
    } else {
      var list = FS.Log.all();
      html = (list.length ? '<div class="log-list">' + list.map(function (l) {
        return '<div class="log-item">' + icon("edit") + "<div>" + esc(l.text) + (l.by ? '<div class="small muted">by ' + esc(l.by) + "</div>" : "") + "</div><time>" + new Date(l.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) + "</time></div>";
      }).join("") + "</div>" : '<p class="muted">No changes yet. ' + (canEdit() ? "Correct a figure or add a year to see it here." : "Once your access is approved, your edits will be listed here.") + "</p>") +
        '<p class="small muted" style="margin-top:14px">Edits are saved on this device only. Other visitors still see the original results.</p>' +
        (DB.edited ? '<button class="btn btn-danger btn-sm" type="button" data-reset style="margin-top:10px">' + icon("refresh") + "Reset to original data</button>" : "");
      p.innerHTML = html;
      var rb = $("#edit-panel [data-reset]"); if (rb) rb.addEventListener("click", resetAll);
      return;
    }
    p.innerHTML = '<div class="table-wrap" style="max-height:560px">' + html + "</div>";
  }

  // ---------------------------------------------------------------- browse
  function renderCards() {
    $("#tables").innerHTML = TABLES.concat(VIEWS).map(function (t) {
      var isView = t.name.indexOf("v_") === 0;
      return '<button class="table-card" type="button" data-t="' + t.name + '" aria-pressed="' + (t.name === state.table) + '"><strong>' + t.name + "</strong><span>" + (isView ? "view · " : "") + fmt.n(count(t.name)) + " rows</span></button>";
    }).join("");
  }
  function renderGrid() {
    var cols = columns(state.table), where = "", params = [];
    if (state.q) { where = " WHERE " + cols.map(function (c) { return "CAST(" + c + " AS TEXT) LIKE ?"; }).join(" OR "); cols.forEach(function () { params.push("%" + state.q + "%"); }); }
    var total = DB.val("SELECT COUNT(*) FROM " + state.table + where, params);
    var pages = Math.max(1, Math.ceil(total / PAGE)); state.page = Math.min(state.page, pages - 1);
    var order = state.sort && cols.indexOf(state.sort) >= 0 ? " ORDER BY " + state.sort + (state.dir < 0 ? " DESC" : " ASC") : "";
    var rows = DB.rows("SELECT * FROM " + state.table + where + order + " LIMIT " + PAGE + " OFFSET " + state.page * PAGE, params);
    var numeric = cols.map(function (c) { return rows.length && rows.every(function (r) { return r[c] === null || typeof r[c] === "number"; }); });
    $("#t-count").textContent = fmt.n(total) + " row" + (total === 1 ? "" : "s");
    $("#grid").innerHTML = "<thead><tr>" + cols.map(function (c, i) {
      var s = state.sort === c ? (state.dir > 0 ? "ascending" : "descending") : "none";
      return '<th scope="col" class="' + (numeric[i] ? "num" : "") + '" aria-sort="' + s + '"><button type="button" data-sort="' + c + '" title="' + esc(DICT[c] || "") + '">' + c + "</button></th>";
    }).join("") + "</tr></thead><tbody>" +
      (rows.length ? rows.map(function (r) { return "<tr>" + cols.map(function (c, i) { var v = r[c]; return '<td class="' + (numeric[i] ? "num" : "") + '">' + (v === null ? '<span class="muted">–</span>' : numeric[i] && Number.isInteger(v) && c !== "year" ? fmt.n(v) : esc(v)) + "</td>"; }).join("") + "</tr>"; }).join("")
        : '<tr><td colspan="' + cols.length + '" class="muted" style="text-align:center;padding:28px">No rows match your search.</td></tr>') + "</tbody>";
    var from = total ? state.page * PAGE + 1 : 0, to = Math.min(total, (state.page + 1) * PAGE);
    $("#t-pager").innerHTML = "<span>Showing " + fmt.n(from) + "–" + fmt.n(to) + " of " + fmt.n(total) + '</span><div class="btn-row"><button class="btn btn-sm" type="button" data-p="-1"' + (state.page === 0 ? " disabled" : "") + '>Previous</button><span class="small" style="align-self:center">Page ' + (state.page + 1) + " of " + pages + '</span><button class="btn btn-sm" type="button" data-p="1"' + (state.page >= pages - 1 ? " disabled" : "") + ">Next</button></div>";
  }

  // ---------------------------------------------------------------- exports
  function csv(cols, values) {
    var cell = function (v) { if (v === null || v === undefined) return ""; var s = String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    return "﻿" + [cols.map(cell).join(",")].concat(values.map(function (row) { return row.map(cell).join(","); })).join("\r\n");
  }
  function download(name, blob) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }
  function stamp() { return "uk_crime_2010_2021_" + (DB.edited ? "edited_" : "") + new Date().toISOString().slice(0, 10); }
  function dictionaryRows() {
    var out = [["table", "column", "meaning"]];
    TABLES.concat(VIEWS).forEach(function (t) { columns(t.name).forEach(function (c) { out.push([t.name, c, DICT[c] || ""]); }); });
    return out;
  }
  var EXPORTS = {
    xlsx: function () {
      var wb = XLSX.utils.book_new();
      TABLES.concat(VIEWS).forEach(function (t) {
        var r = allRows(t.name), ws = XLSX.utils.aoa_to_sheet([r.columns].concat(r.values));
        ws["!cols"] = r.columns.map(function (c) { return { wch: Math.min(40, Math.max(12, c.length + 4)) }; });
        XLSX.utils.book_append_sheet(wb, ws, t.name.slice(0, 31));
      });
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(dictionaryRows()), "data_dictionary");
      XLSX.writeFile(wb, stamp() + ".xlsx");
      return "Excel workbook with " + (TABLES.length + VIEWS.length + 1) + " sheets";
    },
    zip: function () {
      var zip = new JSZip();
      TABLES.forEach(function (t) { var r = allRows(t.name); zip.file(t.name + ".csv", csv(r.columns, r.values)); });
      VIEWS.forEach(function (v) { var r = allRows(v.name); zip.file("views/" + v.name + ".csv", csv(r.columns, r.values)); });
      var d = dictionaryRows(); zip.file("data_dictionary.csv", csv(d[0], d.slice(1)));
      zip.file("README.txt", "UK street-level crime 2010-2021: results of the PySpark run over 65,078,250 records\r\nCreated " + new Date().toLocaleString("en-GB") + (DB.edited ? " (includes edits made in the browser)" : " (original results)") + "\r\nSource data: https://data.police.uk/data/ (Open Government Licence v3.0)\r\nCode: https://github.com/Freezyhub/Uk-Crime-Data-Analysis-using-Pyspark\r\n");
      return zip.generateAsync({ type: "blob" }).then(function (blob) { download(stamp() + "_csv.zip", blob); return "ZIP with " + (TABLES.length + VIEWS.length + 1) + " CSV files"; });
    },
    json: function () {
      var out = { exported_at: new Date().toISOString(), includes_browser_edits: DB.edited, source: "https://data.police.uk/data/", tables: {} };
      TABLES.forEach(function (t) { out.tables[t.name] = DB.rows("SELECT * FROM " + t.name); });
      download(stamp() + ".json", new Blob([JSON.stringify(out, null, 2)], { type: "application/json" }));
      return "JSON file with all " + TABLES.length + " tables";
    },
    db: function () {
      download(stamp() + ".db", new Blob([DB.db.export()], { type: "application/x-sqlite3" }));
      DB.db.exec("PRAGMA foreign_keys = ON");
      return "SQLite database. Open it with DB Browser for SQLite or Python's sqlite3";
    }
  };
  function runExport(kind, btn) {
    btn.disabled = true;
    Promise.resolve().then(function () { return EXPORTS[kind](); })
      .then(function (what) { FS.UI.toast("Downloaded: " + what + ".", "ok"); })
      .catch(function (e) { FS.UI.toast("The download could not be created: " + e.message, "err"); })
      .then(function () { btn.disabled = false; });
  }
  function dictionaryModal() {
    var t = TABLES.concat(VIEWS).filter(function (x) { return x.name === state.table; })[0];
    var m = FS.UI.modal({
      wide: true, title: state.table, subtitle: t ? esc(t.about) : "",
      body: '<div class="table-wrap"><table class="data"><thead><tr><th>Column</th><th>What it means</th></tr></thead><tbody>' +
        columns(state.table).map(function (c) { return '<tr><td class="mono">' + c + '</td><td style="white-space:normal">' + esc(DICT[c] || "Calculated in the view.") + "</td></tr>"; }).join("") + "</tbody></table></div>",
      foot: '<button class="btn btn-primary" type="button" data-x>Got it</button>'
    });
    m.$("[data-x]").addEventListener("click", m.close);
  }

  function renderAll() { renderSource(); renderEdit(); renderCards(); renderGrid(); }

  FS.boot("data", {
    ready: function () {
      DB = FS.DB;
      MOTION.init();
      renderAccess(); renderAll();
      $("#edit-tabs").addEventListener("click", function (e) { var b = e.target.closest("[data-tab]"); if (b) { tab = b.dataset.tab; renderEdit(); } });
      $("#edit-tabs").addEventListener("keydown", function (e) {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        var bs = $$("#edit-tabs button"), i = bs.indexOf(document.activeElement); if (i < 0) return;
        var n = bs[(i + (e.key === "ArrowRight" ? 1 : bs.length - 1)) % bs.length]; n.focus(); tab = n.dataset.tab; renderEdit(); e.preventDefault();
      });
      $("#edit-panel").addEventListener("click", function (e) {
        var row = e.target.closest("[data-key]"); if (!row) return;
        var k = row.dataset.key;
        if (tab === "yearly") editYear(Number(k)); else if (tab === "types") editType(k); else if (tab === "forces") editForce(k);
      });
      $("#add-year").addEventListener("click", function () { editYear(null); });
      $("#tables").addEventListener("click", function (e) {
        var b = e.target.closest("[data-t]"); if (!b) return;
        state.table = b.dataset.t; state.sort = null; state.page = 0; state.q = ""; $("#t-search").value = "";
        renderCards(); renderGrid();
      });
      $("#grid").addEventListener("click", function (e) {
        var b = e.target.closest("[data-sort]"); if (!b) return;
        if (state.sort === b.dataset.sort) state.dir *= -1; else { state.sort = b.dataset.sort; state.dir = 1; }
        renderGrid();
      });
      $("#t-pager").addEventListener("click", function (e) { var b = e.target.closest("[data-p]"); if (b) { state.page += Number(b.dataset.p); renderGrid(); } });
      var t; $("#t-search").addEventListener("input", function (e) { clearTimeout(t); t = setTimeout(function () { state.q = e.target.value.trim(); state.page = 0; renderGrid(); }, 180); });
      $("#dict-btn").addEventListener("click", dictionaryModal);
      $("#csv-btn").addEventListener("click", function () {
        var r = allRows(state.table);
        download(state.table + ".csv", new Blob([csv(r.columns, r.values)], { type: "text/csv;charset=utf-8" }));
        FS.UI.toast("Downloaded " + state.table + ".csv (" + fmt.n(r.values.length) + " rows).", "ok");
      });
      $$("[data-export]").forEach(function (b) { b.addEventListener("click", function () { runExport(b.dataset.export, b); }); });
      document.addEventListener("fs:data", renderAll);
      document.addEventListener("fs:access", function () { renderAccess(); renderEdit(); });
    }
  });
})();

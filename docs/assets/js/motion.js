// Motion layer: hero network, scroll progress, tilt, word rise, lazy charts.
(function () {
  "use strict";
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var M = { reduce: reduce };

  // Run fn once the element scrolls into view (immediately if motion is reduced).
  M.whenVisible = function (el, fn) {
    if (!el) return;
    if (reduce || !("IntersectionObserver" in window)) { fn(); return; }
    el.classList.add("chart-wait");
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { io.disconnect(); el.classList.add("chart-ready"); el.classList.remove("chart-wait"); fn(); } });
    }, { rootMargin: "0px 0px -10% 0px" });
    io.observe(el);
  };

  // Split a heading into words that rise in turn.
  M.riseWords = function (el) {
    if (!el || reduce) return;
    var i = 0;
    var walk = function (node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (n) {
        if (n.nodeType === 3) {
          var frag = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach(function (part) {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); return; }
            var s = document.createElement("span"); s.className = "w"; s.textContent = part; s.style.animationDelay = (0.08 * i++) + "s"; frag.appendChild(s);
          });
          node.replaceChild(frag, n);
        } else if (n.nodeType === 1) walk(n);
      });
    };
    walk(el); el.classList.add("rise-words");
  };

  // Drifting network of points behind the hero.
  M.heroNet = function (hero) {
    if (!hero || reduce) return;
    var c = document.createElement("canvas"); c.className = "hero-net"; c.setAttribute("aria-hidden", "true");
    hero.insertBefore(c, hero.firstChild);
    var ctx = c.getContext("2d"), dpr = Math.min(2, window.devicePixelRatio || 1), pts = [], W = 0, H = 0, mouse = { x: -999, y: -999 }, running = true;
    var size = function () {
      W = hero.clientWidth; H = hero.clientHeight; c.width = W * dpr; c.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var n = Math.round(Math.min(90, W * H / 14000)); pts = [];
      for (var i = 0; i < n; i++) pts.push({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - 0.5) * 0.35, vy: (Math.random() - 0.5) * 0.35, r: Math.random() * 1.8 + 0.8, hot: Math.random() < 0.12 });
    };
    size(); window.addEventListener("resize", size);
    hero.addEventListener("mousemove", function (e) { var b = hero.getBoundingClientRect(); mouse.x = e.clientX - b.left; mouse.y = e.clientY - b.top; });
    hero.addEventListener("mouseleave", function () { mouse.x = mouse.y = -999; });
    new IntersectionObserver(function (en) { running = en[0].isIntersecting; if (running) requestAnimationFrame(tick); }).observe(hero);
    function tick() {
      if (!running) return;
      ctx.clearRect(0, 0, W, H);
      for (var i = 0; i < pts.length; i++) {
        var p = pts[i];
        p.x += p.vx; p.y += p.vy;
        if (p.x < 0 || p.x > W) p.vx *= -1; if (p.y < 0 || p.y > H) p.vy *= -1;
        var dxm = p.x - mouse.x, dym = p.y - mouse.y, dm = Math.sqrt(dxm * dxm + dym * dym);
        if (dm < 120) { p.x += dxm / dm * 0.8; p.y += dym / dm * 0.8; }
        for (var j = i + 1; j < pts.length; j++) {
          var q = pts[j], dx = p.x - q.x, dy = p.y - q.y, d = dx * dx + dy * dy;
          if (d < 12000) { ctx.strokeStyle = "rgba(47, 52, 55," + (0.22 * (1 - d / 12000)) + ")"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); }
        }
        ctx.fillStyle = p.hot ? "rgba(255, 255, 255,0.9)" : "rgba(47, 52, 55,0.75)";
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fill();
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  };

  // Scroll progress bar.
  M.progress = function () {
    var bar = document.createElement("div"); bar.className = "scroll-progress"; bar.setAttribute("aria-hidden", "true"); document.body.appendChild(bar);
    var upd = function () { var h = document.documentElement.scrollHeight - innerHeight; bar.style.transform = "scaleX(" + (h > 0 ? scrollY / h : 0) + ")"; };
    addEventListener("scroll", upd, { passive: true }); upd();
  };

  // Gentle 3D tilt that follows the pointer.
  M.tilt = function (root) {
    if (reduce || !window.matchMedia("(hover: hover)").matches) return;
    Array.prototype.slice.call((root || document).querySelectorAll("[data-tilt]")).forEach(function (el) {
      el.addEventListener("mousemove", function (e) {
        var b = el.getBoundingClientRect(), x = (e.clientX - b.left) / b.width - 0.5, y = (e.clientY - b.top) / b.height - 0.5;
        el.style.transform = "perspective(900px) rotateX(" + (-y * 6) + "deg) rotateY(" + (x * 8) + "deg) translateY(-4px)";
      });
      el.addEventListener("mouseleave", function () { el.style.transform = ""; });
    });
  };

  // Count up any [data-count] number when it becomes visible.
  M.counters = function (root) {
    Array.prototype.slice.call((root || document).querySelectorAll("[data-count]")).forEach(function (el) {
      var v = Number(el.dataset.count), dec = Number(el.dataset.dec || 0), suf = el.dataset.suffix || "", pre = el.dataset.prefix || "";
      var f = function (x) { return pre + x.toLocaleString("en-GB", { minimumFractionDigits: dec, maximumFractionDigits: dec }) + suf; };
      M.whenVisible(el, function () { FS.UI.countUp(el, v, f); });
    });
  };

  M.init = function () {
    M.progress();
    M.heroNet(document.querySelector(".page-hero"));
    M.riseWords(document.querySelector(".page-hero h1"));
    M.tilt(); M.counters();
  };
  window.MOTION = M;
})();

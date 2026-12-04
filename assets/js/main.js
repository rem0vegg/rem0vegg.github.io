(function () {
  "use strict";

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- Footer year ---------- */
  var year = document.getElementById("year");
  if (year) year.textContent = new Date().getFullYear();

  /* ---------- Scroll progress + nav state ---------- */
  var progress = document.querySelector(".progress");
  var siteNav = document.querySelector(".site-nav");
  var ticking = false;
  var timeline = document.querySelector(".timeline");

  function updateOnScroll() {
    ticking = false;
    var max = document.documentElement.scrollHeight - window.innerHeight;
    var ratio = max > 0 ? window.scrollY / max : 0;
    if (progress) progress.style.transform = "scaleX(" + Math.min(1, Math.max(0, ratio)) + ")";
    if (siteNav) siteNav.classList.toggle("is-scrolled", window.scrollY > 8);
    if (timeline) {
      var rect = timeline.getBoundingClientRect();
      var p = (window.innerHeight * 0.6 - rect.top) / rect.height;
      timeline.style.setProperty("--tp", Math.min(1, Math.max(0, p)).toFixed(3));
    }
  }

  window.addEventListener(
    "scroll",
    function () {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(updateOnScroll);
      }
    },
    { passive: true }
  );
  window.addEventListener("resize", updateOnScroll);
  updateOnScroll();

  /* ---------- Mobile menu ---------- */
  var menuBtn = document.getElementById("menu-toggle");
  var navMenu = document.getElementById("nav-links");

  function closeMenu() {
    if (menuBtn) menuBtn.setAttribute("aria-expanded", "false");
    if (navMenu) navMenu.classList.remove("is-open");
  }

  if (menuBtn && navMenu) {
    menuBtn.addEventListener("click", function () {
      var open = menuBtn.getAttribute("aria-expanded") === "true";
      menuBtn.setAttribute("aria-expanded", String(!open));
      navMenu.classList.toggle("is-open");
    });
    navMenu.querySelectorAll("a").forEach(function (a) {
      a.addEventListener("click", closeMenu);
    });
    document.addEventListener("click", function (e) {
      if (!e.target.closest(".site-nav")) closeMenu();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && navMenu.classList.contains("is-open")) {
        closeMenu();
        menuBtn.focus();
      }
    });
  }

  /* ---------- Reveal on scroll ---------- */
  var reveals = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window && !reduceMotion) {
    // Toggles both ways, so every entrance replays each time it comes back into view
    var revealObserver = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          entry.target.classList.toggle("is-in", entry.isIntersecting);
        });
      },
      { threshold: 0.1, rootMargin: "0px 0px -6% 0px" }
    );
    reveals.forEach(function (el) { revealObserver.observe(el); });
  } else {
    reveals.forEach(function (el) { el.classList.add("is-in"); });
  }

  /* ---------- Logo effects: inline each [data-fx] logo; the effect plays on entry and resets on exit ---------- */
  if ("IntersectionObserver" in window && "fetch" in window && !reduceMotion) {
    var svgSources = {};
    var fetchSvg = function (src) {
      if (!svgSources[src]) {
        svgSources[src] = fetch(src)
          .then(function (r) {
            if (!r.ok) throw new Error(src);
            return r.text();
          })
          .then(function (text) {
            return new DOMParser().parseFromString(text, "image/svg+xml").documentElement;
          });
        // Images inside the SVG are relative to the SVG file, not the page
        var svgBase = new URL(src, document.baseURI);
        svgSources[src] = svgSources[src].then(function (root) {
          Array.prototype.forEach.call(root.querySelectorAll("image"), function (im) {
            im.setAttribute("href", new URL(im.getAttribute("href"), svgBase).href);
          });
          return root;
        });
      }
      return svgSources[src];
    };

    var fxObserver = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          var el = entry.target;
          if (el.localName === "img") {
            // First time in view: swap the static <img> for the inline SVG, then watch the SVG
            if (!entry.isIntersecting) return;
            fxObserver.unobserve(el);
            fetchSvg(el.dataset.svg || el.getAttribute("src")).then(function (root) {
              var svg = document.importNode(root, true);
              svg.setAttribute("class", (el.getAttribute("class") || "") + " fx fx-" + el.dataset.fx);
              if (el.getAttribute("style")) svg.setAttribute("style", el.getAttribute("style"));
              svg.setAttribute("aria-label", el.alt);
              el.replaceWith(svg);
              fxObserver.observe(svg);
            }).catch(function () { /* keep the static <img> */ });
            return;
          }
          el.classList.toggle("is-playing", entry.isIntersecting);
        });
      },
      { threshold: 0.35 }
    );
    document.querySelectorAll("img[data-fx]").forEach(function (el) { fxObserver.observe(el); });
  }

  /* ---------- Section magnet: a settled scroll near a section top eases into it ---------- */
  if (!reduceMotion) {
    var MAGNET_PX = 80;     // a settled scroll this close to a section top is pulled in
    var MAGNET_IDLE = 180;  // ms of stillness required first, so it never fights a gesture
    var magnetTimer = null;
    var navH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--nav-h")) || 0;

    var magnetTargets = function () {
      return Array.prototype.map.call(document.querySelectorAll("header.hero, section[id]"), function (el) {
        var t = el.getBoundingClientRect().top + window.scrollY - navH;
        return t < 8 ? 0 : t;
      });
    };

    var magnetSettle = function () {
      var y = window.scrollY;
      var best = null;
      magnetTargets().forEach(function (t) {
        if (best === null || Math.abs(t - y) < Math.abs(best - y)) best = t;
      });
      if (best !== null && Math.abs(best - y) > 1 && Math.abs(best - y) <= MAGNET_PX) {
        window.scrollTo({ top: best, behavior: "smooth" });
      }
    };

    window.addEventListener(
      "scroll",
      function () {
        clearTimeout(magnetTimer);
        magnetTimer = setTimeout(magnetSettle, MAGNET_IDLE);
      },
      { passive: true }
    );
  }

  /* ---------- Lightbox ---------- */
  var dialog = document.getElementById("lightbox");
  var triggers = Array.prototype.slice.call(document.querySelectorAll("[data-lightbox]"));

  if (dialog && triggers.length) {
    var img = dialog.querySelector(".lb-img");
    var caption = dialog.querySelector(".lb-caption");
    var count = dialog.querySelector(".lb-count");
    var index = 0;

    var show = function (i) {
      index = (i + triggers.length) % triggers.length;
      var btn = triggers[index];
      var thumb = btn.querySelector("img");
      img.classList.remove("is-loaded");
      img.onload = function () { img.classList.add("is-loaded"); };
      img.src = btn.dataset.full;
      img.alt = thumb ? thumb.alt : "";
      var fig = btn.closest("figure");
      var cap = fig ? fig.querySelector("figcaption") : null;
      caption.textContent = cap ? cap.textContent : "";
      count.textContent = index + 1 + " / " + triggers.length;

      // Warm the cache for the neighbours.
      [index - 1, index + 1].forEach(function (n) {
        var pre = new Image();
        pre.src = triggers[(n + triggers.length) % triggers.length].dataset.full;
      });
    };

    triggers.forEach(function (btn, i) {
      btn.addEventListener("click", function () {
        show(i);
        dialog.showModal();
      });
    });

    dialog.querySelector(".lb-close").addEventListener("click", function () { dialog.close(); });
    dialog.querySelector(".lb-prev").addEventListener("click", function () { show(index - 1); });
    dialog.querySelector(".lb-next").addEventListener("click", function () { show(index + 1); });

    // Click on the empty backdrop area closes the dialog.
    dialog.addEventListener("click", function (e) {
      if (!e.target.closest("img, button, .lb-meta")) dialog.close();
    });

    dialog.addEventListener("keydown", function (e) {
      if (e.key === "ArrowLeft") show(index - 1);
      else if (e.key === "ArrowRight") show(index + 1);
    });

    // Swipe on touch screens.
    var startX = null;
    dialog.addEventListener("touchstart", function (e) { startX = e.changedTouches[0].clientX; }, { passive: true });
    dialog.addEventListener("touchend", function (e) {
      if (startX === null) return;
      var dx = e.changedTouches[0].clientX - startX;
      startX = null;
      if (Math.abs(dx) > 50) show(dx > 0 ? index - 1 : index + 1);
    });

    dialog.addEventListener("close", function () {
      img.removeAttribute("src");
      img.classList.remove("is-loaded");
    });
  }

  /* ---------- Skill columns: stagger index; page-wide pointer glow; magnetic buttons ---------- */
  document.querySelectorAll(".skill").forEach(function (el, i) {
    el.style.setProperty("--i", i);
  });
  if (!reduceMotion && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
    // One glow for the whole page, in viewport coordinates, updated once per frame
    var glowFrame = false;
    var glowX = 0;
    var glowY = 0;
    window.addEventListener(
      "pointermove",
      function (e) {
        glowX = e.clientX;
        glowY = e.clientY;
        if (glowFrame) return;
        glowFrame = true;
        window.requestAnimationFrame(function () {
          document.documentElement.style.setProperty("--gx", glowX + "px");
          document.documentElement.style.setProperty("--gy", glowY + "px");
          glowFrame = false;
        });
      },
      { passive: true }
    );

    // Magnetic buttons: lean slightly toward the pointer
    document.querySelectorAll(".btn").forEach(function (el) {
      el.addEventListener(
        "pointermove",
        function (e) {
          var r = el.getBoundingClientRect();
          var x = (e.clientX - r.left - r.width / 2) * 0.18;
          var y = (e.clientY - r.top - r.height / 2) * 0.18;
          el.style.transform = "translate(" + x + "px," + y + "px)";
        },
        { passive: true }
      );
      el.addEventListener("pointerleave", function () { el.style.transform = ""; });
    });
  }

  /* ---------- Writeups: category filter + show more ---------- */
  var wuRoot = document.getElementById("writeups");
  if (wuRoot) {
    var WU_ROWS = 4; // rows shown before "Show all" (measured: 4 rows at every breakpoint)
    var wuGrid = wuRoot.querySelector(".wu-grid");
    var wuCards = Array.prototype.slice.call(wuRoot.querySelectorAll(".wu"));
    var wuChips = Array.prototype.slice.call(wuRoot.querySelectorAll(".wu-filters button"));
    var wuMore = wuRoot.querySelector(".wu-more");
    var wuCount = wuRoot.querySelector(".wu-count");
    var wuFilter = "all";
    var wuExpanded = false;

    var wuRender = function () {
      var matches = wuCards.filter(function (c) {
        return wuFilter === "all" || c.dataset.cat === wuFilter;
      });
      var cols = getComputedStyle(wuGrid).gridTemplateColumns.split(" ").length || 1;
      var perPage = cols * WU_ROWS;
      var limit = wuExpanded ? matches.length : perPage;
      wuCards.forEach(function (c) { c.hidden = true; });
      matches.forEach(function (c, i) { c.hidden = i >= limit; });
      wuCount.textContent = "Showing " + Math.min(limit, matches.length) + " of " + matches.length;
      wuMore.hidden = matches.length <= perPage;
      wuMore.textContent = wuExpanded ? "Show fewer" : "Show all " + matches.length;
      wuMore.setAttribute("aria-expanded", String(wuExpanded));
    };

    wuChips.forEach(function (chip) {
      chip.addEventListener("click", function () {
        wuFilter = chip.dataset.filter;
        wuExpanded = false;
        wuChips.forEach(function (c) { c.setAttribute("aria-pressed", String(c === chip)); });
        wuRender();
      });
    });
    wuMore.addEventListener("click", function () {
      wuExpanded = !wuExpanded;
      wuRender();
    });
    // Sorting reorders the cards in the DOM (and the array), then the filter/limit runs again
    var wuSort = wuRoot.querySelector("#wu-sort");
    var cmpTitle = function (a, b) { return a.dataset.title.localeCompare(b.dataset.title); };
    var wuSorters = {
      event: function (a, b) { return a.dataset.event - b.dataset.event || cmpTitle(a, b); },
      difficulty: function (a, b) { return a.dataset.diff - b.dataset.diff || cmpTitle(a, b); },
      category: function (a, b) { return a.dataset.catname.localeCompare(b.dataset.catname) || cmpTitle(a, b); },
      title: cmpTitle
    };
    if (wuSort) {
      wuSort.addEventListener("change", function () {
        wuCards.sort(wuSorters[wuSort.value] || wuSorters.event);
        wuCards.forEach(function (c) { wuGrid.appendChild(c); });
        wuRender();
      });
    }

    // Column count changes with width, so the visible row count is recomputed on resize
    var wuResizeFrame = false;
    window.addEventListener("resize", function () {
      if (wuResizeFrame) return;
      wuResizeFrame = true;
      window.requestAnimationFrame(function () {
        wuResizeFrame = false;
        wuRender();
      });
    });
    wuRender();
  }

  /* ---------- Copy email ---------- */
  var copyBtn = document.getElementById("copy-email");
  var status = document.getElementById("copy-status");
  if (copyBtn && status) {
    var timer;
    copyBtn.addEventListener("click", function () {
      var email = copyBtn.dataset.email;
      var done = function (msg) {
        status.textContent = msg;
        clearTimeout(timer);
        timer = setTimeout(function () { status.textContent = ""; }, 2200);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(email).then(
          function () { done("Copied"); },
          function () { done("Copy failed"); }
        );
      } else {
        done("Copy failed");
      }
    });
  }
})();

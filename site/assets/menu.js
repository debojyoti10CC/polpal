// Header dropdowns: open on hover (mouse) or click/tap, close on Escape or outside click.
(function () {
  var menus = Array.prototype.slice.call(document.querySelectorAll("[data-mm]"));
  if (!menus.length) return;
  var hover = window.matchMedia("(hover: hover) and (min-width: 861px)");

  function set(m, open) {
    m.classList.toggle("is-open", open);
    m.querySelector(".mm-trigger").setAttribute("aria-expanded", String(open));
  }
  function closeAll(except) {
    menus.forEach(function (m) {
      if (m !== except) set(m, false);
    });
  }

  menus.forEach(function (m) {
    var t = m.querySelector(".mm-trigger");
    var timer;
    t.addEventListener("click", function (e) {
      e.preventDefault();
      // With a mouse, hover already opened it: a click keeps it open.
      var open = hover.matches ? true : !m.classList.contains("is-open");
      closeAll(m);
      set(m, open);
    });
    m.addEventListener("mouseenter", function () {
      if (!hover.matches) return;
      clearTimeout(timer);
      closeAll(m);
      set(m, true);
    });
    m.addEventListener("mouseleave", function () {
      if (!hover.matches) return;
      timer = setTimeout(function () {
        set(m, false);
      }, 140);
    });
    m.addEventListener("focusout", function (e) {
      if (!m.contains(e.relatedTarget)) set(m, false);
    });
  });

  // The card on the right shows the hovered or focused item's illustration.
  menus.forEach(function (m) {
    var card = m.querySelector(".mm-card");
    var items = Array.prototype.slice.call(m.querySelectorAll(".mm-item[data-art]"));
    if (!card || !items.length) return;
    function show(it) {
      card.setAttribute("data-active", it.getAttribute("data-art"));
      items.forEach(function (x) {
        x.classList.toggle("is-active", x === it);
      });
    }
    items.forEach(function (it) {
      it.addEventListener("mouseenter", function () { show(it); });
      it.addEventListener("focus", function () { show(it); });
    });
    show(items[0]);
  });

  document.addEventListener("click", function (e) {
    if (!e.target.closest("[data-mm]")) closeAll();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    var open = menus.filter(function (m) {
      return m.classList.contains("is-open");
    })[0];
    if (open) {
      set(open, false);
      open.querySelector(".mm-trigger").focus();
    }
  });
})();

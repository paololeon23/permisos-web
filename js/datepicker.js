/* Calendario propio: reemplaza el popup nativo del input date. */
(function (root) {
  var QBE = root.QBE || (root.QBE = {});
  var MES = [
    "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
    "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
  ];
  var DIA = ["Do", "Lu", "Ma", "Mi", "Ju", "Vi", "Sa"];
  var openWrap = null;
  var viewY = 0;
  var viewM = 0;

  function pad(n) {
    return (n < 10 ? "0" : "") + n;
  }
  function ymd(d) {
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
  function parseYmd(s) {
    var m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    var d = new Date(+m[1], +m[2] - 1, +m[3]);
    if (d.getFullYear() !== +m[1] || d.getMonth() !== +m[2] - 1 || d.getDate() !== +m[3]) return null;
    return d;
  }
  function todayYmd() {
    return ymd(new Date());
  }
  function placePop(wrap) {
    var pop = wrap._pop || wrap.querySelector(".qbe-dp-pop");
    var btn = wrap.querySelector(".qbe-dp-btn");
    if (!pop || !btn) return;
    var r = btn.getBoundingClientRect();
    var w = Math.min(292, Math.max(260, window.innerWidth - 24));
    var left = Math.min(Math.max(12, r.left), window.innerWidth - w - 12);
    pop.style.width = w + "px";
    pop.style.left = left + "px";
    pop.style.right = "auto";
    pop.classList.remove("is-above");
    /* medir tras mostrar */
    pop.hidden = false;
    var h = pop.offsetHeight || 320;
    var below = r.bottom + 8;
    var above = r.top - 8 - h;
    if (below + h > window.innerHeight - 12 && above > 12) {
      pop.style.top = Math.max(12, above) + "px";
      pop.classList.add("is-above");
    } else {
      pop.style.top = Math.min(below, window.innerHeight - h - 12) + "px";
    }
  }
  function close() {
    if (!openWrap) return;
    openWrap.classList.remove("is-open");
    var pop = openWrap._pop || openWrap.querySelector(".qbe-dp-pop");
    if (pop) {
      pop.hidden = true;
      pop.classList.remove("is-portal", "is-above");
      if (openWrap._popHome) openWrap._popHome.appendChild(pop);
    }
    var btn = openWrap.querySelector(".qbe-dp-btn");
    if (btn) btn.setAttribute("aria-expanded", "false");
    openWrap = null;
  }
  function setValue(input, value) {
    if (!input) return;
    input.value = value || "";
    try {
      input.dispatchEvent(new Event("change", { bubbles: true }));
      input.dispatchEvent(new Event("input", { bubbles: true }));
    } catch (e) {
      /* IE fallback no needed */
    }
    syncFace(input._qbeDp);
  }
  function syncFace(wrap) {
    if (!wrap) return;
    var input = wrap._input;
    var face = wrap.querySelector(".qbe-dp-face");
    if (!input || !face) return;
    var d = parseYmd(input.value);
    face.textContent = d
      ? pad(d.getDate()) + " / " + pad(d.getMonth() + 1) + " / " + d.getFullYear()
      : "dd / mm / aaaa";
    face.classList.toggle("is-empty", !d);
  }
  function paint(wrap) {
    var root = wrap._pop || wrap;
    var grid = root.querySelector(".qbe-dp-grid");
    var title = root.querySelector(".qbe-dp-title");
    var input = wrap._input;
    if (!grid || !title || !input) return;
    title.textContent = MES[viewM] + " de " + viewY;
    var selected = String(input.value || "");
    var hoy = todayYmd();
    var first = new Date(viewY, viewM, 1);
    var start = first.getDay();
    var daysIn = new Date(viewY, viewM + 1, 0).getDate();
    var prevDays = new Date(viewY, viewM, 0).getDate();
    var html = "";
    var i;
    for (i = 0; i < 7; i += 1) {
      html += '<span class="qbe-dp-dow">' + DIA[i] + "</span>";
    }
    for (i = 0; i < 42; i += 1) {
      var dayNum;
      var y = viewY;
      var m = viewM;
      var muted = false;
      if (i < start) {
        dayNum = prevDays - start + i + 1;
        m -= 1;
        if (m < 0) {
          m = 11;
          y -= 1;
        }
        muted = true;
      } else if (i >= start + daysIn) {
        dayNum = i - start - daysIn + 1;
        m += 1;
        if (m > 11) {
          m = 0;
          y += 1;
        }
        muted = true;
      } else {
        dayNum = i - start + 1;
      }
      var val = y + "-" + pad(m + 1) + "-" + pad(dayNum);
      var cls = "qbe-dp-day";
      if (muted) cls += " is-muted";
      if (val === selected) cls += " is-selected";
      if (val === hoy) cls += " is-today";
      html +=
        '<button type="button" class="' +
        cls +
        '" data-ymd="' +
        val +
        '" aria-label="' +
        val +
        '">' +
        dayNum +
        "</button>";
    }
    grid.innerHTML = html;
  }
  function open(wrap) {
    if (openWrap && openWrap !== wrap) close();
    var input = wrap._input;
    var base = parseYmd(input && input.value) || new Date();
    viewY = base.getFullYear();
    viewM = base.getMonth();
    paint(wrap);
    wrap.classList.add("is-open");
    var pop = wrap._pop || wrap.querySelector(".qbe-dp-pop");
    if (pop) {
      wrap._pop = pop;
      wrap._popHome = wrap;
      pop.classList.add("is-portal");
      document.body.appendChild(pop);
      placePop(wrap);
    }
    var btn = wrap.querySelector(".qbe-dp-btn");
    if (btn) btn.setAttribute("aria-expanded", "true");
    openWrap = wrap;
  }
  function enhance(input) {
    if (!input || input._qbeDp) return input._qbeDp;
    var field = input.closest(".field") || input.parentNode;
    var wrap = document.createElement("div");
    wrap.className = "qbe-dp";
    wrap._input = input;
    input._qbeDp = wrap;
    input.classList.add("qbe-dp-native");
    input.setAttribute("tabindex", "-1");
    input.setAttribute("aria-hidden", "true");

    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "qbe-dp-btn";
    btn.setAttribute("aria-haspopup", "dialog");
    btn.setAttribute("aria-expanded", "false");
    btn.setAttribute("aria-label", input.getAttribute("aria-label") || "Elegir fecha");
    btn.innerHTML =
      '<span class="qbe-dp-face is-empty">dd / mm / aaaa</span>' +
      '<span class="qbe-dp-ico" aria-hidden="true"></span>';

    var pop = document.createElement("div");
    pop.className = "qbe-dp-pop";
    pop.hidden = true;
    pop.setAttribute("role", "dialog");
    pop.innerHTML =
      '<div class="qbe-dp-head">' +
      '<button type="button" class="qbe-dp-nav" data-dir="-1" aria-label="Mes anterior">‹</button>' +
      '<div class="qbe-dp-title"></div>' +
      '<button type="button" class="qbe-dp-nav" data-dir="1" aria-label="Mes siguiente">›</button>' +
      "</div>" +
      '<div class="qbe-dp-grid"></div>' +
      '<div class="qbe-dp-foot">' +
      '<button type="button" class="qbe-dp-clear">Borrar</button>' +
      '<button type="button" class="qbe-dp-today">Hoy</button>' +
      "</div>";

    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);
    wrap.appendChild(btn);
    wrap.appendChild(pop);
    if (field && field.classList) field.classList.add("has-qbe-dp");

    syncFace(wrap);

    btn.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (wrap.classList.contains("is-open")) close();
      else open(wrap);
    });

    pop.addEventListener("click", function (e) {
      e.stopPropagation();
      var t = e.target;
      if (!t) return;
      var nav = t.closest(".qbe-dp-nav");
      if (nav) {
        var dir = +nav.getAttribute("data-dir") || 0;
        viewM += dir;
        if (viewM < 0) {
          viewM = 11;
          viewY -= 1;
        } else if (viewM > 11) {
          viewM = 0;
          viewY += 1;
        }
        paint(wrap);
        placePop(wrap);
        return;
      }
      var day = t.closest(".qbe-dp-day");
      if (day) {
        setValue(input, day.getAttribute("data-ymd") || "");
        close();
        return;
      }
      if (t.closest(".qbe-dp-clear")) {
        setValue(input, "");
        close();
        return;
      }
      if (t.closest(".qbe-dp-today")) {
        setValue(input, todayYmd());
        close();
      }
    });
    window.addEventListener(
      "resize",
      function () {
        if (openWrap === wrap) placePop(wrap);
      },
      { passive: true }
    );
    window.addEventListener(
      "scroll",
      function () {
        if (openWrap === wrap) placePop(wrap);
      },
      true
    );

    input.addEventListener("change", function () {
      syncFace(wrap);
    });

    try {
      var obs = new MutationObserver(function () {
        syncFace(wrap);
      });
      obs.observe(input, { attributes: true, attributeFilter: ["value"] });
    } catch (err) {
      /* ignore */
    }

    var desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    if (desc && desc.set) {
      Object.defineProperty(input, "value", {
        configurable: true,
        enumerable: true,
        get: function () {
          return desc.get.call(this);
        },
        set: function (v) {
          desc.set.call(this, v);
          syncFace(wrap);
        },
      });
    }

    return wrap;
  }
  function bind(rootEl) {
    var scope = rootEl || document;
    scope.querySelectorAll('input[type="date"]').forEach(enhance);
  }
  document.addEventListener("click", function (e) {
    if (!openWrap) return;
    var pop = openWrap._pop || openWrap.querySelector(".qbe-dp-pop");
    if (openWrap.contains(e.target)) return;
    if (pop && pop.contains(e.target)) return;
    close();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") close();
  });
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      bind(document);
    });
  } else {
    bind(document);
  }
  QBE.datepicker = { bind: bind, enhance: enhance, close: close };
})(window);

/* Sidebar, menú, cuenta y rutas del panel permisos RH. */
(function (root) {
  var QBE = root.QBE || (root.QBE = {});
  var booted = false;

  function $(id) {
    return document.getElementById(id);
  }
  function toast(msg, bad) {
    var el = $("toast");
    if (!el) return;
    el.textContent = msg;
    el.className = "toast" + (bad ? " is-bad" : "");
    el.hidden = false;
    clearTimeout(toast.t);
    toast.t = setTimeout(function () {
      el.hidden = true;
    }, 2800);
  }
  function closeMenu() {
    var side = $("sidebar");
    var back = $("backdrop");
    if (side) side.classList.remove("open");
    if (back) back.classList.remove("show");
  }
  function paintUser() {
    var s = QBE.auth.session() || {};
    var name = s.nombre || s.usuario || "RR.HH.";
    ["hello-name", "hello-menu-name"].forEach(function (id) {
      var el = $(id);
      if (el) el.textContent = name;
    });
  }
  function hoyIso() {
    var now = new Date();
    return (
      now.getFullYear() +
      "-" +
      ("0" + (now.getMonth() + 1)).slice(-2) +
      "-" +
      ("0" + now.getDate()).slice(-2)
    );
  }
  function paintHrDate() {
    var el = $("hr-date");
    if (!el) return;
    var day = hoyIso();
    el.setAttribute("datetime", day);
    try {
      var label = new Date().toLocaleDateString("es-PE", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      });
      el.textContent = label.charAt(0).toUpperCase() + label.slice(1);
    } catch (err) {
      var p = day.split("-");
      el.textContent = p[2] + "/" + p[1] + "/" + p[0];
    }
  }
  function weekDays(dayIso) {
    var base = new Date(dayIso + "T12:00:00");
    var dow = (base.getDay() + 6) % 7;
    var mon = new Date(base);
    mon.setDate(base.getDate() - dow);
    var labels = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
    var out = [];
    for (var i = 0; i < 7; i++) {
      var d = new Date(mon);
      d.setDate(mon.getDate() + i);
      var iso =
        d.getFullYear() +
        "-" +
        ("0" + (d.getMonth() + 1)).slice(-2) +
        "-" +
        ("0" + d.getDate()).slice(-2);
      out.push({ iso: iso, label: labels[i], today: iso === dayIso });
    }
    return out;
  }
  function feedHtml(list) {
    if (!list.length) return '<p class="dash-empty">Sin incidencias recientes.</p>';
    return list
      .map(function (r) {
        return (
          '<div class="dash-feed-row">' +
          '<span class="dash-feed-ico ' +
          esc(r.cls || "") +
          '">' +
          esc(r.mark || "·") +
          "</span>" +
          "<div><strong>" +
          esc(r.nombre) +
          "</strong><small>" +
          esc(r.detalle) +
          "</small></div>" +
          "<time>" +
          esc(r.hora) +
          "</time></div>"
        );
      })
      .join("");
  }
  function isoCampoFecha(fecha) {
    var m = String(fecha || "").match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return m[3] + "-" + ("0" + m[2]).slice(-2) + "-" + ("0" + m[1]).slice(-2);
    if (/^\d{4}-\d{2}-\d{2}/.test(String(fecha || ""))) return String(fecha).slice(0, 10);
    return "";
  }
  function paintDashPanels(day, perms, campoHoyRows, movHoy) {
    var feed = $("dash-feed");
    var campoAll = QBE.campo && QBE.campo.rows ? QBE.campo.rows() : [];
    var sorted = (campoAll || []).slice().sort(function (a, b) {
      var da = isoCampoFecha(a.fecha);
      var db = isoCampoFecha(b.fecha);
      if (da !== db) return db.localeCompare(da);
      var ha = String(a.hora || "");
      var hb = String(b.hora || "");
      if (ha !== hb) return hb.localeCompare(ha);
      return String(b.id || "").localeCompare(String(a.id || ""));
    });
    var seen = {};
    var items = [];
    sorted.forEach(function (r) {
      if (items.length >= 3) return;
      var key = String(r.dni || r.trabajador || r.id || "");
      if (!key || seen[key]) return;
      seen[key] = 1;
      items.push({
        hora: (r.fecha ? r.fecha + " · " : "") + (r.hora || "—"),
        nombre: r.trabajador || "Sin nombre",
        detalle: (r.incidencia || "Incidencia") + (r.dni ? " · " + r.dni : ""),
        mark: "IC",
        cls: "is-campo",
      });
    });
    if (feed) feed.innerHTML = feedHtml(items);

    var sinCarnet = (perms || []).filter(function (r) {
      return QBE.data && QBE.data.rowDay && QBE.data.rowDay(r) === day && !(QBE.data.esSi && QBE.data.esSi(r.carnetVerificado));
    }).length;
    var crit = (campoHoyRows || []).filter(function (r) {
      var n = Number(r.acumulado) || 0;
      return n >= 2 || /crit|medida/i.test(String(r.tipo || ""));
    }).length;
    var revisar = (perms || []).filter(function (r) {
      if (!(QBE.data && QBE.data.rowDay) || QBE.data.rowDay(r) !== day) return false;
      var sinResp = !String(r.responsable || r.jefeDirecto || "").trim();
      var sinMot = !String(r.motivo || "").trim();
      return sinResp || sinMot;
    }).length;
    if ($("pend-perm")) $("pend-perm").textContent = String(revisar);
    if ($("pend-campo")) $("pend-campo").textContent = String(crit);
    if ($("pend-carnet")) $("pend-carnet").textContent = String(sinCarnet);

    var days = weekDays(day);
    var counts = {};
    days.forEach(function (d) {
      counts[d.iso] = 0;
    });
    (perms || []).forEach(function (r) {
      var d = QBE.data && QBE.data.rowDay ? QBE.data.rowDay(r) : "";
      if (counts[d] != null) counts[d] += 1;
    });
    campoAll.forEach(function (r) {
      var d = isoCampoFecha(r.fecha);
      if (counts[d] != null) counts[d] += 1;
    });
    var max = 1;
    days.forEach(function (d) {
      if (counts[d.iso] > max) max = counts[d.iso];
    });
    var total = 0;
    var week = $("dash-week");
    if (week) {
      week.innerHTML = days
        .map(function (d) {
          var n = counts[d.iso] || 0;
          total += n;
          var h = Math.max(8, Math.round((n / max) * 120));
          return (
            '<div class="dash-week-col' +
            (d.today ? " is-today" : "") +
            '"><strong>' +
            n +
            '</strong><i class="dash-week-bar' +
            (n ? " is-on" : "") +
            '" style="height:' +
            h +
            'px"></i><span>' +
            d.label +
            "</span></div>"
          );
        })
        .join("");
    }
    if ($("dash-week-total")) $("dash-week-total").textContent = total + " reg.";
  }
  /** Resumen diario: solo conteos de hoy (no el histórico). */
  function paintDailyBoard() {
    var day = hoyIso();
    var start = new Date(day + "T00:00:00").getTime();
    var end = start + 86400000;
    var perms = QBE.app && QBE.app.records ? QBE.app.records() : [];
    var permHoy = perms.filter(function (r) {
      return QBE.data && QBE.data.rowDay ? QBE.data.rowDay(r) === day : false;
    }).length;
    var campoHoyRows = QBE.campo && QBE.campo.today ? QBE.campo.today() : [];
    var campoHoy = campoHoyRows.length;
    var movs = QBE.audit && QBE.audit.load ? QBE.audit.load() : [];
    var movHoy = movs.filter(function (r) {
      var t = Number(r && r.at) || 0;
      return t >= start && t < end;
    });
    if ($("hr-perm")) $("hr-perm").textContent = String(permHoy);
    if ($("hr-campo")) $("hr-campo").textContent = String(campoHoy);
    if ($("hr-mov")) $("hr-mov").textContent = String(movHoy.length);
    if ($("hr-alertas")) $("hr-alertas").textContent = String(campoHoy);
    paintDashPanels(day, perms, campoHoyRows, movHoy);
  }
  function route() {
    var h = String(location.hash || "#/dashboard");
    document.querySelectorAll(".nav a").forEach(function (a) {
      a.classList.toggle("on", a.getAttribute("href") === h || (h === "#/dashboard" && a.getAttribute("href") === "#/dashboard"));
    });
    document.querySelectorAll(".page").forEach(function (p) {
      var id = "#/" + p.getAttribute("data-page");
      p.classList.toggle("on", id === h || (h === "#/dashboard" && p.getAttribute("data-page") === "dashboard"));
    });
    closeMenu();
    if (h === "#/movimientos" && QBE.audit) {
      QBE.audit.bind();
      QBE.audit.render();
    }
    if (h === "#/dashboard" && QBE.campo) QBE.campo.ensure();
    if (h === "#/campo" && QBE.campo) QBE.campo.ensure();
    if (QBE.audit && route.last && route.last !== h) {
      var names = {
        "#/dashboard": "Dashboard",
        "#/detalle": "Detalle permisos",
        "#/campo": "Incidencia Campo",
        "#/movimientos": "Movimientos",
      };
      QBE.audit.add("Página", names[h] || h);
    }
    route.last = h;
  }
  function bind() {
    if (bind.done) return;
    bind.done = true;
    if ($("menu"))
      $("menu").addEventListener("click", function () {
        $("sidebar").classList.toggle("open");
        $("backdrop").classList.toggle("show");
      });
    if ($("backdrop")) $("backdrop").addEventListener("click", closeMenu);
    var hello = $("hello-btn");
    var menu = $("hello-menu");
    if (hello && menu) {
      hello.addEventListener("click", function () {
        var open = hello.getAttribute("aria-expanded") === "true";
        hello.setAttribute("aria-expanded", open ? "false" : "true");
        menu.hidden = open;
      });
      document.addEventListener("click", function (e) {
        if (!hello.contains(e.target) && !menu.contains(e.target)) {
          hello.setAttribute("aria-expanded", "false");
          menu.hidden = true;
        }
      });
    }
    document.addEventListener(
      "click",
      function (e) {
        if (!e.target.closest || !e.target.closest("[data-logout]")) return;
        e.preventDefault();
        doLogout();
      },
      true
    );
    if ($("refresh-btn"))
      $("refresh-btn").addEventListener("click", function () {
        if (String(location.hash) === "#/campo" && QBE.campo && QBE.campo.reload) QBE.campo.reload();
        else if (QBE.app && QBE.app.reload) QBE.app.reload();
      });
    bindNotes();
    root.addEventListener("hashchange", route);
  }
  function afterLogin() {
    paintUser();
    paintHrDate();
    paintDailyBoard();
    if (!booted) {
      booted = true;
      bind();
      if (QBE.app && QBE.app.boot) QBE.app.boot();
    } else if (QBE.app && QBE.app.reload) {
      QBE.app.reload();
    }
    route();
    startDesk();
  }
  function start() {
    bind();
    paintHrDate();
    paintDailyBoard();
    if (!QBE.auth.require()) return;
    afterLogin();
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }
  function entries() {
    var live = QBE.campo && QBE.campo.today ? QBE.campo.today() : [];
    return live.map(function (r) {
      return {
        nombre: r.trabajador || "Sin nombre",
        dni: r.dni || "",
        hora: r.hora || "—",
        tipo: r.incidencia || "Incidencia",
      };
    });
  }
  function syncNotes() {
    var list = entries();
    var badge = $("note-count");
    var ul = $("note-list");
    if (badge) {
      badge.textContent = String(list.length);
      badge.hidden = !list.length;
    }
    paintDailyBoard();
    if (ul) {
      ul.innerHTML = list.length
        ? list
            .map(function (r) {
              return (
                "<li><div><strong>" + esc(r.nombre) + "</strong><small>" + esc(r.dni) +
                "</small></div><span>" + esc(r.hora) + "<em>" + esc(r.tipo) + "</em></span></li>"
              );
            })
            .join("")
        : '<li class="note-empty">Nadie ha entrado en este momento.</li>';
    }
  }
  function bindNotes() {
    var btn = $("note-btn");
    var panel = $("note-panel");
    if (!btn || !panel || bindNotes.done) return;
    bindNotes.done = true;
    syncNotes();
    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      var open = btn.getAttribute("aria-expanded") === "true";
      btn.setAttribute("aria-expanded", open ? "false" : "true");
      panel.hidden = open;
      if (!open) syncNotes();
    });
    document.addEventListener("click", function (e) {
      if (!btn.contains(e.target) && !panel.contains(e.target)) {
        btn.setAttribute("aria-expanded", "false");
        panel.hidden = true;
      }
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        btn.setAttribute("aria-expanded", "false");
        panel.hidden = true;
      }
    });
  }
  function startDesk() {}
  function stopDesk() {}
  function doLogout() {
    stopDesk();
    if (QBE.auth) QBE.auth.logout();
    location.hash = "#/dashboard";
    location.reload();
  }
  QBE.notify = { sync: syncNotes };
  QBE.shell = { start: start, afterLogin: afterLogin, toast: toast, paintDaily: paintDailyBoard };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})(typeof window !== "undefined" ? window : globalThis);

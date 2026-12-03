/* Incidencias de campo — ACUMULADOS + SEGUIMIENTO/HISTORIAL (misma API). */
(function (root) {
  var QBE = root.QBE || (root.QBE = {});
  var API =
    "https://script.google.com/macros/s/AKfycbzGUtiJX7Qr9RY64qy_TjXj8N7vaLW1Rn8UCF8HezJPXng0HmUKJ7m6pVJu8A9JzHQ7/exec";
  var COUNTS = [
    { id: "instruccion", label: "Incumplió la instrucción", short: "Instrucción" },
    { id: "tardia", label: "Llegada tardía", short: "Tardía" },
    { id: "falta", label: "Inasistencia", short: "Inasistencia" },
    { id: "epp", label: "EPP y seguridad", short: "EPP" },
    { id: "bpa", label: "BPA e inocuidad", short: "BPA" },
    { id: "fruta", label: "Calidad de fruta", short: "Fruta" },
    { id: "conducta", label: "Conducta", short: "Conducta" },
  ];
  var SIZES = [20, 50, 100];
  var ESTADOS_RRHH = [
    { id: "pendiente", label: "Pendiente", cls: "st-pend" },
    { id: "revision", label: "En revisión", cls: "st-rev" },
    { id: "cerrada", label: "Cerrada", cls: "st-cer" },
  ];
  var ACCIONES_RRHH = [
    "Llamada de atención",
    "Reunión con supervisor",
    "Seguimiento",
    "Medida disciplinaria",
    "Cierre del caso",
  ];
  /* Flujo RR.HH. (3 estados): Pendiente → En revisión → Cerrada. No se regresa. */
  var FLUJO_ORDEN = {
    pendiente: 0,
    revision: 1,
    cerrada: 2,
  };
  var FLUJO_NEXT = {
    pendiente: ["revision", "cerrada"],
    revision: ["revision", "cerrada"],
    cerrada: ["cerrada"],
  };
  var state = {
    rows: [],
    view: [],
    page: 1,
    size: 20,
    dni: "",
    loaded: false,
    busy: false,
    manageId: "",
    saving: false,
  };
  var rrLocal = {};

  function $(id) {
    return document.getElementById(id);
  }
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  function fold(s) {
    return String(s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  }
  function num(v) {
    var n = Number(v);
    return isFinite(n) && n > 0 ? n : 0;
  }
  function nivelDe(row) {
    var a = num(row.acumulado);
    if (row.tipo === "medida" || row.tipo === "dt" || a >= 3) return "Medida";
    if (row.tipo === "critico" || row.tipo === "escrita" || a >= 2) return "Estado crítico";
    return "Incidencia";
  }
  function listFrom(data) {
    if (Array.isArray(data)) return data;
    if (data && Array.isArray(data.data)) return data.data;
    if (data && Array.isArray(data.records)) return data.records;
    return [];
  }
  function normalize(raw) {
    raw = raw || {};
    var t = raw.trabajador || {};
    var s = raw.supervisor || {};
    var c = raw.conteos || {};
    var conteos = {};
    COUNTS.forEach(function (item) {
      conteos[item.id] = num(c[item.id]);
    });
    var acumulado = num(raw.acumulado);
    COUNTS.forEach(function (item) {
      if (conteos[item.id] > acumulado) acumulado = conteos[item.id];
    });
    return {
      id: String(raw.id || ""),
      fecha: String(raw.fecha || ""),
      hora: String(raw.hora || ""),
      trabajador: String(t.nombre || ""),
      dni: String(t.dni || ""),
      cargo: String(t.cargo || ""),
      incidencia: String(raw.motivoLabel || ""),
      responsable: String(s.nombre || ""),
      dniResp: String(s.dni || ""),
      conteos: conteos,
      acumulado: acumulado,
      tipo: raw.tipo || "",
      texto: String(raw.texto || raw.descripcion || ""),
      estadoRrhh: normEstado(raw.estadoRrhh || raw.estado || "pendiente"),
      accionRrhh: String(raw.accionRrhh || raw.accion || ""),
      fechaAtencion: String(raw.fechaAtencion || ""),
      observacionRrhh: String(raw.observacionRrhh || raw.observacion || ""),
      historialApi: Array.isArray(raw.historial) ? raw.historial : [],
    };
  }
  function applyJoinedRrhh(rows) {
    (rows || []).forEach(function (r) {
      if (!r || !r.id) return;
      var hist = (r.historialApi || []).map(function (h) {
        return histEntry({
          when: h.when || "",
          title: h.title || (h.estado ? estadoMeta(h.estado).label + " – RR. HH." : h.text || ""),
          detail: h.observacion || h.detail || "",
          text: h.text || "",
        });
      });
      if (hist.length) hist = hist.slice().reverse();
      rrLocal[r.id] = {
        estado: normEstado(r.estadoRrhh || "pendiente"),
        accion: r.accionRrhh || ACCIONES_RRHH[0],
        fechaAtencion: r.fechaAtencion || "",
        observacion: r.observacionRrhh || "",
        historial: hist,
      };
    });
  }
  function countHtml(n) {
    n = num(n);
    if (!n) return '<span class="cnt cnt-0">—</span>';
    var cls = n >= 3 ? "cnt-3" : n === 2 ? "cnt-2" : "cnt-1";
    return '<span class="cnt ' + cls + '">' + n + "</span>";
  }
  function nivelHtml(label) {
    var cls = "nivel-inc";
    if (label === "Medida") cls = "nivel-med";
    else if (label === "Estado crítico") cls = "nivel-cri";
    return '<span class="nivel ' + cls + '">' + esc(label) + "</span>";
  }
  function estadoMeta(id) {
    var hit = null;
    ESTADOS_RRHH.forEach(function (e) {
      if (e.id === id) hit = e;
    });
    return hit || ESTADOS_RRHH[0];
  }
  function normEstado(id) {
    var s = String(id || "pendiente");
    if (s === "seguimiento" || s === "atendida") return "revision";
    return Object.prototype.hasOwnProperty.call(FLUJO_ORDEN, s) ? s : "pendiente";
  }
  function puedeTransicionar(from, to) {
    from = normEstado(from);
    to = normEstado(to);
    var allow = FLUJO_NEXT[from] || ["pendiente"];
    return allow.indexOf(to) >= 0;
  }
  function casoCerrado(rr) {
    return normEstado(rr && rr.estado) === "cerrada";
  }
  function validarSeguimiento(prev, next) {
    var from = normEstado(prev.estado);
    var to = normEstado(next.estado);
    if (from === "cerrada") {
      return "El caso ya está cerrado. No se puede modificar ni regresar.";
    }
    if (to === "pendiente") {
      return "Todos los casos empiezan en Pendiente. Elija En revisión o Cerrada.";
    }
    if (!puedeTransicionar(from, to)) {
      return (
        "No se puede pasar de «" +
        estadoMeta(from).label +
        "» a «" +
        estadoMeta(to).label +
        "». El flujo solo avanza (Pendiente → En revisión → Cerrada)."
      );
    }
    if (!String(next.accion || "").trim()) {
      return "Elija la acción tomada.";
    }
    if (to === "cerrada" && next.accion !== "Cierre del caso") {
      return "Para cerrar el caso la acción debe ser «Cierre del caso».";
    }
    if (next.accion === "Cierre del caso" && to !== "cerrada") {
      return "Si la acción es «Cierre del caso», el estado debe ser Cerrada.";
    }
    if (to === "revision" || to === "cerrada") {
      if (!String(next.observacion || "").trim()) {
        return "Ingrese una observación para registrar el avance.";
      }
    }
    if (to === "cerrada") {
      if (!String(next.fechaAtencion || "").trim()) {
        return "Indique la fecha de atención antes de cerrar el caso.";
      }
    }
    return "";
  }
  function estadosPermitidos(from) {
    from = normEstado(from);
    var allow = FLUJO_NEXT[from] || ["revision", "cerrada"];
    return ESTADOS_RRHH.filter(function (e) {
      return e.id !== "pendiente" && allow.indexOf(e.id) >= 0;
    });
  }
  function histEntry(h) {
    h = h || {};
    if (h.title || h.detail) {
      return {
        when: h.when || "",
        title: h.title || h.text || "",
        detail: h.detail || "",
        text: h.text || [h.title, h.detail].filter(Boolean).join(" — "),
      };
    }
    var raw = String(h.text || "");
    var parts = raw.split(/\s+[—–-]\s+/);
    if (parts.length >= 2) {
      return {
        when: h.when || "",
        title: parts[0],
        detail: parts.slice(1).join(" — "),
        text: raw,
      };
    }
    return {
      when: h.when || "",
      title: raw || "Actualización",
      detail: "",
      text: raw,
    };
  }
  function esRegistroItem(h) {
    if (!h) return false;
    if (h.kind === "registro") return true;
    return fold(h.title || h.text || "").indexOf("registro de incidencia") >= 0;
  }
  function histHtml(list) {
    var items = list || [];
    var last = items.length - 1;
    return items
      .map(function (item, idx) {
        var h = histEntry(item);
        var detail = String(h.detail || "").trim();
        var long = detail.length > 90;
        var detailHtml = "";
        if (detail) {
          detailHtml =
            '<div class="hist-detail-wrap' +
            (long ? " is-clamp" : "") +
            '">' +
            '<p class="hist-detail">' +
            esc(detail) +
            "</p>" +
            (long
              ? '<button type="button" class="hist-more" data-hist-more>Ver más</button>'
              : "") +
            "</div>";
        }
        return (
          '<li class="' +
          (idx === last ? "is-latest" : "") +
          (esRegistroItem(item) ? " is-registro" : "") +
          '">' +
          '<span class="hist-dot" aria-hidden="true"></span>' +
          '<div class="hist-body">' +
          '<strong class="hist-when">' +
          esc(h.when || "—") +
          "</strong>" +
          '<span class="hist-title">' +
          esc(h.title || "—") +
          "</span>" +
          detailHtml +
          "</div></li>"
        );
      })
      .join("");
  }
  function sessionUser() {
    try {
      var s = QBE.auth && QBE.auth.session ? QBE.auth.session() : null;
      return String((s && (s.nombre || s.name || s.user || s.email)) || "") || "RR.HH.";
    } catch (e) {
      return "RR.HH.";
    }
  }
  function seedRegistro(row) {
    return {
      when: String((row && row.fecha) || "") + (row && row.hora ? " " + row.hora : ""),
      title: "Registro de incidencia (Supervisor)",
      detail: row && row.incidencia ? String(row.incidencia) : "",
      text: "Registro de incidencia (Supervisor)",
      kind: "registro",
    };
  }
  function seedHistorial(row) {
    return [seedRegistro(row)];
  }
  function tieneRegistroIncidencia(list) {
    return (list || []).some(esRegistroItem);
  }
  /**
   * Orden fijo:
   * 1) Registro de incidencia (Supervisor) — siempre primero
   * 2+) avances RR.HH. en orden (En revisión, luego Cerrada, etc.)
   */
  function ensureRegistroHistorial(row, list) {
    var reg = seedRegistro(row);
    var rest = [];
    (list || []).forEach(function (h) {
      if (!h || esRegistroItem(h)) return;
      rest.push(histEntry(h));
    });
    return [reg].concat(rest);
  }
  function appendHistorialEvent(row, list, event) {
    var base = ensureRegistroHistorial(row, list);
    var rest = base.slice(1);
    rest.push({
      when: event.when || "",
      title: event.title || "",
      detail: event.detail || "",
      text: event.text || "",
      kind: event.kind || "rrhh",
    });
    return [base[0]].concat(rest);
  }
  function rrOf(row) {
    var id = String((row && row.id) || "");
    if (rrLocal[id]) {
      var cur = rrLocal[id];
      cur.historial = ensureRegistroHistorial(row, cur.historial || []);
      return cur;
    }
    return {
      estado: "pendiente",
      accion: ACCIONES_RRHH[0],
      fechaAtencion: "",
      observacion: "",
      historial: seedHistorial(row),
    };
  }
  function mergeRrhhPack(pack) {
    pack = pack || {};
    var cases = pack.cases || {};
    var histMap = pack.historial || {};
    Object.keys(cases).forEach(function (id) {
      var c = cases[id] || {};
      var prev = rrLocal[id] || {};
      var hist = (histMap[id] || []).map(function (h) {
        var title = h.title || "";
        if (!title && h.estado) title = estadoMeta(h.estado).label + " – RR. HH.";
        if (!title) title = h.text || "Actualización";
        return histEntry({
          when: h.when || "",
          title: title,
          detail: h.observacion || h.detail || "",
          text: h.text || "",
        });
      });
      if (!hist.length && prev.historial) hist = prev.historial.slice();
      /* API suele venir newest-first → invertir para: 1 registro, 2 revisión, … */
      hist = hist.slice().reverse();
      rrLocal[id] = {
        estado: normEstado(c.estado || "pendiente"),
        accion: c.accion || ACCIONES_RRHH[0],
        fechaAtencion: c.fechaAtencion || "",
        observacion: c.observacion || "",
        historial: hist,
      };
    });
    Object.keys(histMap).forEach(function (id) {
      if (rrLocal[id]) return;
      var hist = (histMap[id] || []).map(function (h) {
        return histEntry({
          when: h.when || "",
          title: h.title || (h.estado ? estadoMeta(h.estado).label + " – RR. HH." : h.text || ""),
          detail: h.observacion || h.detail || "",
          text: h.text || "",
        });
      });
      hist = hist.slice().reverse();
      rrLocal[id] = {
        estado: "pendiente",
        accion: ACCIONES_RRHH[0],
        fechaAtencion: "",
        observacion: "",
        historial: hist,
      };
    });
  }
  function loadRrhh() {
    var q = "?panel=1";
    if (state.dni) q += "&dni=" + encodeURIComponent(state.dni);
    return fetch(API + q, { method: "GET", cache: "no-store", redirect: "follow" })
      .then(function (res) {
        return res.text().then(function (t) {
          if (!res.ok) throw new Error("No se pudo leer seguimiento.");
          var data = t ? JSON.parse(t) : {};
          if (data && (data.cases || data.historial)) mergeRrhhPack(data);
          var rows = listFrom(data).map(normalize);
          if (rows.length) applyJoinedRrhh(rows);
          return data;
        });
      })
      .catch(function () {
        return null;
      });
  }
  function postSeguimiento(payload) {
    return fetch(API, {
      method: "POST",
      cache: "no-store",
      redirect: "follow",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
    }).then(function (res) {
      return res.text().then(function (t) {
        var data = {};
        try {
          data = t ? JSON.parse(t) : {};
        } catch (err) {
          data = {};
        }
        if (!res.ok || data.ok === false) {
          throw new Error((data && data.error) || "No se pudo guardar el seguimiento.");
        }
        return data;
      });
    });
  }
  function estadoHtml(estadoId) {
    var meta = estadoMeta(estadoId);
    return '<span class="rrhh-st ' + meta.cls + '">' + esc(meta.label) + "</span>";
  }
  function fmtAtencion(iso) {
    var m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return "—";
    return m[3] + "/" + m[2] + "/" + m[1];
  }
  function isoFecha(fecha) {
    var m = String(fecha || "").match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return m[3] + "-" + ("0" + m[2]).slice(-2) + "-" + ("0" + m[1]).slice(-2);
    if (/^\d{4}-\d{2}-\d{2}/.test(String(fecha || ""))) return String(fecha).slice(0, 10);
    return "";
  }
  function applyFilter() {
    var desde = $("campo-desde") ? String($("campo-desde").value || "") : "";
    var hasta = $("campo-hasta") ? String($("campo-hasta").value || "") : "";
    var motivo = $("campo-motivo") ? String($("campo-motivo").value || "*") : "*";
    var nivel = $("campo-nivel") ? String($("campo-nivel").value || "*") : "*";
    state.view = (state.rows || []).filter(function (r) {
      var day = isoFecha(r.fecha);
      if (desde && day && day < desde) return false;
      if (hasta && day && day > hasta) return false;
      if (motivo && motivo !== "*") {
        var hit = num(r.conteos[motivo]) > 0;
        var label = COUNTS.filter(function (c) { return c.id === motivo; })[0];
        var inc = fold(r.incidencia);
        if (!hit && label) {
          if (inc.indexOf(fold(label.label)) >= 0) hit = true;
          else if (label.short && inc.indexOf(fold(label.short)) >= 0) hit = true;
          else if (inc.indexOf(fold(motivo)) >= 0) hit = true;
        }
        if (!hit) return false;
      }
      if (nivel && nivel !== "*" && nivelDe(r) !== nivel) return false;
      return true;
    });
    // Más reciente primero (fecha + hora)
    state.view.sort(function (a, b) {
      var da = isoFecha(a.fecha) || "";
      var db = isoFecha(b.fecha) || "";
      if (da !== db) return db.localeCompare(da);
      var ha = String(a.hora || "");
      var hb = String(b.hora || "");
      if (ha !== hb) return hb.localeCompare(ha);
      return String(b.id || "").localeCompare(String(a.id || ""));
    });
    var pages = Math.max(1, Math.ceil(state.view.length / state.size));
    if (state.page > pages) state.page = pages;
  }
  function paintKpis() {
    var rows = state.view;
    var personas = {};
    var crit = 0;
    var med = 0;
    rows.forEach(function (r) {
      if (r.dni) personas[r.dni] = 1;
      var n = nivelDe(r);
      if (n === "Medida") med += 1;
      else if (n === "Estado crítico") crit += 1;
    });
    if ($("campo-kpi-n")) $("campo-kpi-n").textContent = String(rows.length);
    if ($("campo-kpi-p")) $("campo-kpi-p").textContent = String(Object.keys(personas).length);
    if ($("campo-kpi-c")) $("campo-kpi-c").textContent = String(crit);
    if ($("campo-kpi-m")) $("campo-kpi-m").textContent = String(med);
    if ($("side-campo")) $("side-campo").textContent = String(rows.length);
    if (QBE.notify && QBE.notify.sync) QBE.notify.sync();
    else if (QBE.shell && QBE.shell.paintDaily) QBE.shell.paintDaily();
  }
  function paint() {
    applyFilter();
    var head = $("campo-head");
    var body = $("campo-body");
    if (!head || !body) return;
    var headers = [
      "Fecha",
      "Hora",
      "Trabajador",
      "DNI",
      "Nivel",
      "Acumulado",
      "Responsable",
      "Estado RR. HH.",
      "Fecha de atención",
      "Acciones",
    ];
    head.innerHTML = headers
      .map(function (h, i) {
        var cls = "";
        if (i === 4) cls = ' class="th-nivel"';
        else if (i === 5) cls = ' class="th-acum"';
        else if (i === headers.length - 1) cls = ' class="th-acciones"';
        else if (i === 7 || i === 8) cls = ' class="th-rrhh"';
        return "<th" + cls + ">" + esc(h) + "</th>";
      })
      .join("");
    var pages = Math.max(1, Math.ceil(state.view.length / state.size));
    var from = (state.page - 1) * state.size;
    var pageRows = state.view.slice(from, from + state.size);
    if (!pageRows.length) {
      body.innerHTML =
        '<tr class="empty"><td colspan="' +
        headers.length +
        '">' +
        (state.dni
          ? "No hay acumulados para ese DNI."
          : "No hay acumulados para ese corte. Busque un DNI para ver su historial.") +
        "</td></tr>";
    } else {
      body.innerHTML = pageRows
        .map(function (r) {
          var rr = rrOf(r);
          var cells = [
            esc(r.fecha || "—"),
            esc(r.hora || "—"),
            esc(r.trabajador || "—"),
            esc(r.dni || "—"),
            nivelHtml(nivelDe(r)),
            '<span class="cnt-btn" aria-hidden="true">' + countHtml(r.acumulado) + "</span>",
            esc(r.responsable || "—"),
            estadoHtml(rr.estado),
            esc(fmtAtencion(rr.fechaAtencion)),
            '<button type="button" class="gestionar-btn" data-campo-open="' +
              esc(r.id) +
              '" aria-label="Gestionar incidencia">' +
              '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4l10.5-10.5a1.8 1.8 0 0 0-2.5-2.5L5.5 17.5V20z" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M13 6.5l4 4" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>' +
              "Gestionar</button>",
          ];
          return (
            '<tr class="campo-row">' +
            cells
              .map(function (c, i) {
                var cls = "";
                if (i === 4) cls = ' class="td-nivel"';
                else if (i === 5) cls = ' class="td-acum"';
                else if (i === cells.length - 1) cls = ' class="td-acciones"';
                else if (i === 7 || i === 8) cls = ' class="td-rrhh"';
                return "<td" + cls + ">" + c + "</td>";
              })
              .join("") +
            "</tr>"
          );
        })
        .join("");
    }
    var pager = $("campo-pager");
    if (pager) {
      var opts = SIZES.map(function (n) {
        return '<option value="' + n + '"' + (state.size === n ? " selected" : "") + ">" + n + "</option>";
      }).join("");
      pager.innerHTML =
        '<div class="pager-size"><span class="pager-label">Mostrar</span>' +
        '<select class="pager-select" data-campo-size aria-label="Filas por página">' +
        opts +
        '</select><span class="pager-label">por página</span></div>' +
        '<div class="pager-nav">' +
        '<button type="button" class="pager-btn" data-campo-go="1"' + (state.page <= 1 ? " disabled" : "") + ">«</button>" +
        '<button type="button" class="pager-btn" data-campo-pg="-1"' + (state.page <= 1 ? " disabled" : "") + ">‹</button>" +
        '<span class="pager-info">Página <strong>' + state.page + "</strong> de <strong>" + pages + "</strong></span>" +
        '<button type="button" class="pager-btn" data-campo-pg="1"' + (state.page >= pages ? " disabled" : "") + ">›</button>" +
        '<button type="button" class="pager-btn" data-campo-go="' + pages + '"' + (state.page >= pages ? " disabled" : "") + ">»</button>" +
        "</div>";
    }
    paintKpis();
    paintAlertas(state.rows || []);
    var chip = $("campo-chip");
    if (chip) {
      chip.textContent = state.dni
        ? "Historial del DNI " + state.dni + " · solo lectura"
        : "Acumulados de la hoja. Busque un DNI para ver a una persona.";
    }
  }
  function paintAlertas(rows) {
    rows = rows || [];
    var med = 0;
    var cri = 0;
    var inc = 0;
    var byTipo = {};
    COUNTS.forEach(function (c) { byTipo[c.id] = 0; });
    rows.forEach(function (r) {
      var n = nivelDe(r);
      if (n === "Medida") med += 1;
      else if (n === "Estado crítico") cri += 1;
      else inc += 1;
      COUNTS.forEach(function (c) {
        if (num(r.conteos[c.id]) > 0 || fold(r.incidencia).indexOf(fold(c.label)) >= 0) byTipo[c.id] += 1;
      });
    });
    var total = Math.max(rows.length, 1);
    function setBar(id, n) {
      var el = $(id);
      if (el) el.textContent = String(n);
    }
    function setWidth(id, n) {
      var el = $(id);
      if (el) el.style.width = Math.round((n / total) * 100) + "%";
    }
    setBar("alert-med", med);
    setBar("alert-cri", cri);
    setBar("alert-inc", inc);
    setWidth("alert-med-bar", med);
    setWidth("alert-cri-bar", cri);
    setWidth("alert-inc-bar", inc);
    var list = $("alert-list");
    if (list) {
      var watch = rows.filter(function (r) {
        var n = nivelDe(r);
        return n === "Medida" || n === "Estado crítico";
      }).slice(0, 6);
      if (!watch.length) {
        list.innerHTML = '<li class="alert-empty">Sin casos en crítico o medida para este corte.</li>';
      } else {
        list.innerHTML = watch.map(function (r) {
          var n = nivelDe(r);
          var cls = n === "Medida" ? "nivel-med" : "nivel-cri";
          return (
            "<li><div><strong>" + esc(r.trabajador || "—") + "</strong><small>" +
            esc(r.dni || "") + " · " + esc(r.incidencia || "—") + " · " + esc(r.fecha || "") +
            '</small></div><span class="nivel ' + cls + '">' + esc(n) + "</span></li>"
          );
        }).join("");
      }
    }
    var dist = $("alert-dist");
    if (dist) {
      var max = 1;
      COUNTS.forEach(function (c) { if (byTipo[c.id] > max) max = byTipo[c.id]; });
      dist.innerHTML = COUNTS.map(function (c) {
        var n = byTipo[c.id];
        var w = Math.round((n / max) * 100);
        return (
          '<div class="alert-row"><span>' + esc(c.label) + "</span><b>" + n +
          '</b><div class="alert-bar"><i style="width:' + w + '%"></i></div></div>'
        );
      }).join("");
    }
  }
  function setLoading(on, text) {
    var el = $("loading");
    if (!el) return;
    el.hidden = !on;
    var t = $("loading-text");
    if (t && text) t.textContent = text;
  }
  function load(dni, quiet) {
    if (state.busy) return Promise.resolve();
    state.busy = true;
    state.dni = String(dni || "").replace(/\D/g, "");
    if (!quiet) setLoading(true, "Cargando incidencias…");
    /* Un solo GET panel: ACUMULADOS + SEGUIMIENTO + HISTORIAL ya unidos. */
    var url = API + "?panel=1" + (state.dni ? "&dni=" + encodeURIComponent(state.dni) : "");
    return fetch(url, { method: "GET", cache: "no-store", redirect: "follow" })
      .then(function (res) {
        return res.text().then(function (t) {
          if (!res.ok) throw new Error("No se pudo leer acumulados.");
          return t ? JSON.parse(t) : [];
        });
      })
      .then(function (data) {
        /* Fallback si aún no desplegaron el .gs nuevo (respuesta array). */
        if (Array.isArray(data)) {
          state.rows = data.map(normalize);
          return loadRrhh().then(function () {
            return data;
          });
        }
        if (data && (data.cases || data.historial)) mergeRrhhPack(data);
        state.rows = listFrom(data).map(normalize);
        applyJoinedRrhh(state.rows);
        return data;
      })
      .then(function () {
        state.page = 1;
        state.loaded = true;
        paint();
        if (!quiet && QBE.shell && QBE.shell.toast) {
          QBE.shell.toast(state.rows.length + " acumulado" + (state.rows.length === 1 ? "" : "s"));
        }
      })
      .catch(function (err) {
        state.rows = [];
        state.loaded = true;
        paint();
        if (!quiet && QBE.shell && QBE.shell.toast) {
          QBE.shell.toast((err && err.message) || "No se pudo cargar incidencias.", true);
        }
      })
      .finally(function () {
        state.busy = false;
        if (!quiet) setLoading(false);
      });
  }
  function ensure() {
    if (!state.loaded) load("");
    else paint();
  }
  function reload(quiet) {
    load(state.dni, quiet);
  }
  function bind() {
    if (bind.done) return;
    bind.done = true;
    var body = $("campo-body");
    if (body) {
      body.addEventListener("click", function (e) {
        var hit = e.target.closest("[data-campo-open]");
        if (!hit) return;
        openActa(hit.getAttribute("data-campo-open"));
      });
    }
    var modal = $("campo-modal");
    if (modal) {
      modal.addEventListener("click", function (e) {
        if (e.target.id === "campo-modal" || e.target.id === "campo-modal-close") closeActa();
      });
      modal.addEventListener("click", function (e) {
        var more = e.target.closest("[data-hist-more]");
        if (more) {
          e.preventDefault();
          var wrap = more.closest(".hist-detail-wrap");
          if (!wrap) return;
          var open = wrap.classList.toggle("is-open");
          wrap.classList.toggle("is-clamp", !open);
          more.textContent = open ? "Ver menos" : "Ver más";
          if (open) {
            var bodyScroll = $("campo-modal-body");
            if (bodyScroll) {
              try {
                wrap.scrollIntoView({ block: "nearest", behavior: "smooth" });
              } catch (err) {
                /* ignore */
              }
            }
          }
          return;
        }
        var save = e.target.closest("[data-campo-save]");
        if (!save) return;
        e.preventDefault();
        saveGestion();
      });
    }
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeActa();
    });
    var dni = $("campo-dni");
    var go = function () {
      load(dni ? dni.value : "");
    };
    if ($("campo-buscar")) $("campo-buscar").addEventListener("click", go);
    if (dni) {
      dni.addEventListener("keydown", function (e) {
        if (e.key === "Enter") {
          e.preventDefault();
          go();
        }
      });
    }
    if ($("campo-hoy")) {
      $("campo-hoy").addEventListener("click", function () {
        if (dni) dni.value = "";
        var hoy = fechaHoyInput();
        if ($("campo-desde")) $("campo-desde").value = hoy;
        if ($("campo-hasta")) $("campo-hasta").value = hoy;
        if ($("campo-motivo")) {
          $("campo-motivo").value = "*";
          if (QBE.selects) QBE.selects.refresh($("campo-motivo"));
        }
        if ($("campo-nivel")) {
          $("campo-nivel").value = "*";
          if (QBE.selects) QBE.selects.refresh($("campo-nivel"));
        }
        if (state.dni) load("");
        else {
          state.page = 1;
          paint();
        }
      });
    }
    if ($("campo-excel")) {
      $("campo-excel").addEventListener("click", function () {
        exportExcel();
      });
    }
    ["campo-desde", "campo-hasta", "campo-motivo", "campo-nivel"].forEach(function (id) {
      var el = $(id);
      if (!el) return;
      el.addEventListener("change", function () {
        state.page = 1;
        paint();
      });
    });
    var pager = $("campo-pager");
    if (pager) {
      pager.addEventListener("click", function (e) {
        var goBtn = e.target.closest("[data-campo-go]");
        if (goBtn && !goBtn.disabled) {
          state.page = Number(goBtn.getAttribute("data-campo-go")) || 1;
          paint();
          return;
        }
        var step = e.target.closest("[data-campo-pg]");
        if (!step || step.disabled) return;
        state.page += Number(step.getAttribute("data-campo-pg")) || 0;
        paint();
      });
      pager.addEventListener("change", function (e) {
        var sel = e.target.closest("[data-campo-size]");
        if (!sel) return;
        var n = Number(sel.value);
        if (SIZES.indexOf(n) < 0) return;
        state.size = n;
        state.page = 1;
        paint();
      });
    }
  }

  /* Quita frases plantilla que se repiten en todos; deja solo lo puntual para RR.HH. */
  function esFrasePlantilla(s) {
    var t = fold(s);
    if (!t) return true;
    if (/^se registra( llamada de)? incidencia a /.test(t)) return true;
    if (/^incidencia\s*:/.test(t)) return true;
    if (/queda constancia del registro/.test(t)) return true;
    if (/es la (primera|segunda|tercera|cuarta|\d+)\s*(vez|incidencia)/.test(t)) return true;
    if (/^llamada de incidencia/.test(t)) return true;
    return false;
  }
  function observacionesPuntuales(texto) {
    var raw = String(texto || "").replace(/\s+/g, " ").trim();
    if (!raw) return [];
    var parts = raw
      .replace(/([.!?])\s+/g, "$1|")
      .split("|")
      .map(function (p) { return p.trim().replace(/^[·\-–]\s*/, ""); })
      .filter(function (p) { return p.length > 2; });
    var out = [];
    var seen = {};
    parts.forEach(function (p) {
      if (esFrasePlantilla(p)) return;
      var key = fold(p);
      if (seen[key]) return;
      seen[key] = 1;
      out.push(p);
    });
    return out;
  }
  function openActa(id) {
    var row = null;
    (state.rows || []).forEach(function (r) {
      if (String(r.id) === String(id)) row = r;
    });
    var modal = $("campo-modal");
    var body = $("campo-modal-body");
    if (!row || !modal || !body) return;
    var rr = rrOf(row);
    var locked = casoCerrado(rr);
    state.manageId = String(row.id || "");
    if ($("campo-modal-kicker")) $("campo-modal-kicker").textContent = locked ? "Caso cerrado" : "Gestionar incidencia";
    if ($("campo-modal-name")) {
      $("campo-modal-name").textContent =
        (row.fecha || "—") + (row.hora ? " · " + row.hora : "");
    }
    var permitidos = estadosPermitidos(rr.estado);
    var selectedEstado =
      normEstado(rr.estado) === "pendiente"
        ? "revision"
        : normEstado(rr.estado) === "cerrada"
          ? "cerrada"
          : "revision";
    if (
      !permitidos.some(function (e) {
        return e.id === selectedEstado;
      }) &&
      permitidos[0]
    ) {
      selectedEstado = permitidos[0].id;
    }
    var estadoOpts = permitidos
      .map(function (e) {
        return (
          '<option value="' +
          e.id +
          '"' +
          (e.id === selectedEstado ? " selected" : "") +
          ">" +
          esc(e.label) +
          "</option>"
        );
      })
      .join("");
    var accionOpts = ACCIONES_RRHH.map(function (a) {
      return (
        '<option value="' +
        esc(a) +
        '"' +
        (a === rr.accion ? " selected" : "") +
        ">" +
        esc(a) +
        "</option>"
      );
    }).join("");
    var hist = histHtml(rr.historial || []);
    var flujoHint =
      '<p class="gestionar-hint" id="campo-rr-hint">' +
      (locked
        ? "Caso cerrado: solo lectura. No se puede regresar a Pendiente ni editar."
        : "Estado actual: " +
          estadoMeta(rr.estado).label +
          ". Elija En revisión o Cerrada (Pendiente es automático al crear).") +
      "</p>";
    var saveHtml = locked
      ? '<div class="gestionar-actions"><button type="button" class="ghost-btn" disabled>Cerrado</button></div>'
      : '<div class="gestionar-actions"><button type="button" class="tool-btn" data-campo-save>Guardar</button></div>';
    var dis = locked ? " disabled" : "";
    body.innerHTML =
      '<div class="gestionar-grid">' +
      '<section class="gestionar-col">' +
      "<h3>Información del registro</h3>" +
      '<dl class="gestionar-facts">' +
      "<div><dt>Trabajador</dt><dd>" +
      esc(row.trabajador || "—") +
      "</dd></div>" +
      "<div><dt>DNI</dt><dd>" +
      esc(row.dni || "—") +
      "</dd></div>" +
      "<div><dt>Cargo</dt><dd>" +
      esc(row.cargo || "—") +
      "</dd></div>" +
      "<div><dt>Incidencia</dt><dd>" +
      esc(row.incidencia || "—") +
      "</dd></div>" +
      "<div><dt>Responsable (Campo)</dt><dd>" +
      esc(row.responsable || "—") +
      "</dd></div>" +
      "<div><dt>Nivel</dt><dd>" +
      nivelHtml(nivelDe(row)) +
      "</dd></div>" +
      "</dl></section>" +
      '<section class="gestionar-col' +
      (locked ? " is-locked" : "") +
      '">' +
      "<h3>Registro de seguimiento</h3>" +
      flujoHint +
      '<label class="field"><span>Estado</span><select id="campo-rr-estado"' +
      dis +
      ">" +
      estadoOpts +
      "</select></label>" +
      '<label class="field"><span>Acción tomada</span><select id="campo-rr-accion"' +
      dis +
      ">" +
      accionOpts +
      "</select></label>" +
      '<label class="field"><span>Fecha de atención</span><input id="campo-rr-fecha" type="date" value="' +
      esc(rr.fechaAtencion || "") +
      '"' +
      dis +
      " /></label>" +
      '<label class="field field-area"><span>Observación</span><textarea id="campo-rr-obs" rows="4" placeholder="Detalle del seguimiento…"' +
      dis +
      ">" +
      esc(rr.observacion || "") +
      "</textarea></label>" +
      saveHtml +
      "</section>" +
      '<section class="gestionar-col">' +
      "<h3>Historial del caso</h3>" +
      (hist
        ? '<ol class="gestionar-hist">' + hist + "</ol>"
        : '<p class="acta-empty">Sin historial todavía.</p>') +
      "</section></div>";
    modal.hidden = false;
    modal.removeAttribute("hidden");
    document.documentElement.classList.add("campo-modal-open");
    if (QBE.datepicker && QBE.datepicker.bind) QBE.datepicker.bind(body);
    if (QBE.selects && QBE.selects.init) QBE.selects.init(body);
    if (!locked) {
      var estEl = $("campo-rr-estado");
      var accEl = $("campo-rr-accion");
      function syncAccionEstado() {
        if (!estEl || !accEl) return;
        if (accEl.value === "Cierre del caso") estEl.value = "cerrada";
        if (estEl.value === "cerrada" && accEl.value !== "Cierre del caso") {
          accEl.value = "Cierre del caso";
        }
        if (QBE.selects) {
          QBE.selects.refresh(estEl);
          QBE.selects.refresh(accEl);
        }
        var hint = $("campo-rr-hint");
        if (!hint) return;
        var to = estEl.value;
        if (to === "cerrada") {
          hint.textContent =
            "Cerrar caso: observación + fecha de atención. Acción = Cierre del caso. No se revierte.";
        } else {
          hint.textContent =
            "Pasar a En revisión: observación obligatoria. Pendiente no se elige (ya comienza así).";
        }
      }
      if (estEl) estEl.addEventListener("change", syncAccionEstado);
      if (accEl) accEl.addEventListener("change", syncAccionEstado);
      syncAccionEstado();
    }
  }
  function saveGestion() {
    var id = state.manageId;
    if (!id || state.saving) return;
    var row = null;
    (state.rows || []).forEach(function (r) {
      if (String(r.id) === String(id)) row = r;
    });
    if (!row) return;
    var prev = rrOf(row);
    if (casoCerrado(prev)) {
      if (QBE.shell && QBE.shell.toast) {
        QBE.shell.toast("El caso está cerrado. No se puede modificar.", true);
      }
      return;
    }
    var estado = ($("campo-rr-estado") && $("campo-rr-estado").value) || prev.estado;
    var accion = ($("campo-rr-accion") && $("campo-rr-accion").value) || prev.accion;
    var fecha = ($("campo-rr-fecha") && $("campo-rr-fecha").value) || "";
    var obs = ($("campo-rr-obs") && $("campo-rr-obs").value) || "";
    if (accion === "Cierre del caso") estado = "cerrada";
    if (estado === "cerrada") accion = "Cierre del caso";
    var check = validarSeguimiento(prev, {
      estado: estado,
      accion: accion,
      fechaAtencion: fecha,
      observacion: obs,
    });
    if (check) {
      if (QBE.shell && QBE.shell.toast) QBE.shell.toast(check, true);
      return;
    }
    var meta = estadoMeta(estado);
    var now = new Date();
    var stamp =
      ("0" + now.getDate()).slice(-2) +
      "/" +
      ("0" + (now.getMonth() + 1)).slice(-2) +
      "/" +
      now.getFullYear() +
      " " +
      ("0" + now.getHours()).slice(-2) +
      ":" +
      ("0" + now.getMinutes()).slice(-2);
    var title = meta.label + " – RR. HH.";
    var text = title + (obs ? " — " + obs : "");
    var hist = appendHistorialEvent(row, prev.historial || [], {
      when: stamp,
      title: title,
      detail: obs || (accion ? "Acción: " + accion : ""),
      text: text,
      kind: "rrhh",
    });
    var localCase = {
      estado: estado,
      accion: accion,
      fechaAtencion: fecha,
      observacion: obs,
      historial: hist.slice(0, 40),
    };
    var btn = document.querySelector("[data-campo-save]");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Guardando…";
    }
    state.saving = true;
    /* Optimistic: pinta ya; el POST confirma. Sin loading fullscreen ni GET extra. */
    rrLocal[id] = localCase;
    postSeguimiento({
      action: "seguimiento",
      id: id,
      estado: estado,
      accion: accion,
      fechaAtencion: fecha,
      observacion: obs,
      when: stamp,
      text: text,
      usuario: sessionUser(),
    })
      .then(function (data) {
        if (data && data.case) {
          localCase.estado = data.case.estado || localCase.estado;
          localCase.accion = data.case.accion || localCase.accion;
          localCase.fechaAtencion = data.case.fechaAtencion || localCase.fechaAtencion;
          localCase.observacion = data.case.observacion || localCase.observacion;
          rrLocal[id] = localCase;
        }
        if (QBE.shell && QBE.shell.toast) QBE.shell.toast("Guardado · " + meta.label);
        if (QBE.audit) QBE.audit.add("Seguimiento RR.HH.", id + " · " + meta.label);
        closeActa();
        paint();
      })
      .catch(function (err) {
        if (QBE.shell && QBE.shell.toast) {
          QBE.shell.toast(
            (err && err.message) ||
              "No se confirmó el guardado. Revise el despliegue del Apps Script.",
            true
          );
        }
        if (btn) {
          btn.disabled = false;
          btn.textContent = "Guardar";
        }
      })
      .finally(function () {
        state.saving = false;
      });
  }
  function closeActa() {
    var modal = $("campo-modal");
    if (modal) {
      modal.hidden = true;
      modal.setAttribute("hidden", "");
    }
    state.manageId = "";
    document.documentElement.classList.remove("campo-modal-open");
  }
  function rows() {
    return state.rows.slice();
  }
  function exportExcel() {
    applyFilter();
    var rows = state.view || [];
    if (!rows.length) {
      if (QBE.shell && QBE.shell.toast) QBE.shell.toast("No hay incidencias para exportar.", true);
      return false;
    }
    var headers = [
      "Fecha",
      "Hora",
      "Trabajador",
      "DNI",
      "Cargo",
      "Nivel",
      "Incidencia",
      "Responsable",
      "DNI responsable",
      "Acumulado",
      "Observación",
    ];
    var aoa = [headers];
    rows.forEach(function (r) {
      var obs = observacionesPuntuales(r.texto).join(" ");
      aoa.push([
        r.fecha || "",
        r.hora || "",
        r.trabajador || "",
        r.dni || "",
        r.cargo || "",
        nivelDe(r),
        r.incidencia || "",
        r.responsable || "",
        r.dniResp || "",
        num(r.acumulado) || 0,
        obs || "",
      ]);
    });
    var stamp = new Date();
    var name =
      "incidencia-campo-" +
      stamp.getFullYear() +
      ("0" + (stamp.getMonth() + 1)).slice(-2) +
      ("0" + stamp.getDate()).slice(-2) +
      ".xlsx";
    try {
      if (typeof XLSX !== "undefined" && XLSX.utils && XLSX.writeFile) {
        var wb = XLSX.utils.book_new();
        var ws = XLSX.utils.aoa_to_sheet(aoa);
        ws["!cols"] = headers.map(function (h) {
          return { wch: Math.max(12, String(h).length + 4) };
        });
        XLSX.utils.book_append_sheet(wb, ws, "Incidencia Campo");
        XLSX.writeFile(wb, name);
      } else {
        var lines = aoa.map(function (row) {
          return row
            .map(function (v) {
              var s = String(v == null ? "" : v);
              if (/[",\n;]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
              return s;
            })
            .join(";");
        });
        var blob = new Blob(["\ufeff" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = name.replace(/\.xlsx$/i, ".csv");
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
      if (QBE.shell && QBE.shell.toast) QBE.shell.toast("Excel listo · " + name);
      if (QBE.audit) QBE.audit.add("Excel Incidencia Campo", rows.length + " registros");
      return true;
    } catch (err) {
      if (QBE.shell && QBE.shell.toast) QBE.shell.toast("No se pudo exportar el Excel.", true);
      return false;
    }
  }
  function fechaHoyInput() {
    var d = new Date();
    return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
  }
  function today() {
    var hoy = fechaHoyInput();
    return state.rows.filter(function (r) { return isoFecha(r.fecha) === hoy; });
  }
  QBE.campo = { bind: bind, ensure: ensure, reload: reload, load: load, rows: rows, today: today, exportExcel: exportExcel };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();
})(typeof window !== "undefined" ? window : globalThis);

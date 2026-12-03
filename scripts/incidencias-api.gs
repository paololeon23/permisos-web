/** Apps Script pegado al Excel INCIDENCIAS.
 *  Hoja ACUMULADOS: cantidades por incidencia (app campo).
 *  Hoja SEGUIMIENTO: estado RR.HH. actual por Código (web panel).
 *  Hoja HISTORIAL: eventos de seguimiento enlazados por Código.
 *  Pegar TODO este archivo en el editor Apps Script y volver a desplegar la web app. */
var SHEET_ACTIVA = "ACUMULADOS";
var SHEET_SEGUIMIENTO = "SEGUIMIENTO";
var SHEET_HISTORIAL = "HISTORIAL";

var COUNT_COLS = [
  { id: "instruccion", header: "Instrucción" },
  { id: "tardia", header: "Tardía" },
  { id: "falta", header: "Inasistencia" },
  { id: "epp", header: "EPP" },
  { id: "bpa", header: "BPA" },
  { id: "fruta", header: "Fruta" },
  { id: "conducta", header: "Conducta" }
];

var HEADERS = [
  "Código",
  "Fecha",
  "Hora",
  "Trabajador",
  "DNI",
  "Cargo",
  "Nivel",
  "Incidencia",
  "Responsable",
  "DNI responsable"
].concat(COUNT_COLS.map(function (item) { return item.header; })).concat([
  "Acumulado",
  "Texto"
]);

var SEG_HEADERS = [
  "Código",
  "Estado",
  "Acción",
  "Fecha atención",
  "Observación",
  "Actualizado",
  "Usuario"
];

var HIST_HEADERS = [
  "Id",
  "Código",
  "Cuando",
  "Estado",
  "Acción",
  "Fecha atención",
  "Observación",
  "Texto",
  "Usuario"
];

function juntarPanel_(actas) {
  var cases = leerSeguimientoMap_();
  var histMap = leerHistorialMap_();
  var data = (actas || []).map(function (acta) {
    var id = String((acta && acta.id) || "");
    var seg = cases[id] || {
      estado: "pendiente",
      accion: "",
      fechaAtencion: "",
      observacion: "",
      actualizado: "",
      usuario: ""
    };
    return {
      id: acta.id,
      fecha: acta.fecha,
      hora: acta.hora,
      tipo: acta.tipo,
      motivoLabel: acta.motivoLabel,
      conteos: acta.conteos,
      acumulado: acta.acumulado,
      descripcion: acta.descripcion,
      texto: acta.texto,
      trabajador: acta.trabajador,
      supervisor: acta.supervisor,
      columnas: acta.columnas,
      progreso: acta.progreso,
      /* columnas RR.HH. ya unidas */
      estadoRrhh: normEstadoApi_(seg.estado || "pendiente"),
      accionRrhh: String(seg.accion || ""),
      fechaAtencion: String(seg.fechaAtencion || ""),
      observacionRrhh: String(seg.observacion || ""),
      actualizadoRrhh: String(seg.actualizado || ""),
      historial: histMap[id] || []
    };
  });
  return {
    ok: true,
    data: data,
    records: data,
    cases: cases,
    historial: histMap
  };
}

function doGet(e) {
  var params = e && e.parameter ? e.parameter : {};
  return json_(withLock_(function () {
    var activa = sheetActiva_();
    var panel = String(params.panel || "") === "1" || String(params.rrhh || "") === "1";
    var actas = params.dni ? leerDni_(activa, String(params.dni)) : leerTodo_(activa);

    /* App campo: GET simple = solo array ACUMULADOS (sin romper). */
    if (!panel) return actas;

    /* Panel web: junta ACUMULADOS + SEGUIMIENTO + HISTORIAL. */
    sheetSeguimiento_();
    sheetHistorial_();
    return juntarPanel_(actas);
  }));
}

function doPost(e) {
  var body = {};
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
  } catch (error) {
    body = {};
  }
  var out = withLock_(function () {
    if (body.action === "seguimiento" && body.id) {
      return guardarSeguimiento_(body);
    }
    var sh = sheetActiva_();
    if (body.action === "delete" && body.id) {
      borrarFila_(sh, body.id);
      return { ok: true, deleted: String(body.id) };
    }
    var acta = body.acta || body;
    if (acta && acta.id && body.action !== "seguimiento") {
      delete acta.pending;
      delete acta.synced;
      delete acta.confirmado;
      guardarFila_(sh, acta);
      return { ok: true, id: String(acta.id) };
    }
    return { ok: false, error: "Sin acción válida" };
  });
  return json_(out || { ok: true });
}

/** Ejecutar una vez: recrea encabezados de ACUMULADOS. No toca la hoja antigua. */
function crearEncabezados() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error("El script tiene que estar dentro del Excel INCIDENCIAS.");
  var sh = ss.getSheetByName(SHEET_ACTIVA);
  if (!sh) sh = ss.insertSheet(SHEET_ACTIVA);
  var saved = readActas_(sh);
  sh.clear();
  while (sh.getMaxColumns() < HEADERS.length) sh.insertColumnsAfter(sh.getMaxColumns(), 1);
  if (sh.getMaxColumns() > HEADERS.length) {
    sh.deleteColumns(HEADERS.length + 1, sh.getMaxColumns() - HEADERS.length);
  }
  sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
  if (saved.length) writeAll_(sh, dedupeActas_(saved));
  formatearHoja_(sh);
  sheetSeguimiento_();
  sheetHistorial_();
}

/** Ejecutar una vez si hace falta: crea SEGUIMIENTO + HISTORIAL. */
function crearHojasRrhh() {
  sheetSeguimiento_();
  sheetHistorial_();
  return "OK SEGUIMIENTO + HISTORIAL";
}

function sheetArchivo_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error("El script tiene que estar dentro del Excel INCIDENCIAS.");
  var sheets = ss.getSheets();
  for (var i = 0; i < sheets.length; i++) {
    if (sheets[i].getName() !== SHEET_ACTIVA &&
        sheets[i].getName() !== SHEET_SEGUIMIENTO &&
        sheets[i].getName() !== SHEET_HISTORIAL) {
      return sheets[i];
    }
  }
  return sheets[0] || null;
}

function sheetActiva_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error("El script tiene que estar dentro del Excel INCIDENCIAS.");
  var sh = ss.getSheetByName(SHEET_ACTIVA);
  if (!sh) {
    sh = ss.insertSheet(SHEET_ACTIVA);
    asegurarEncabezados_(sh, true);
  } else {
    asegurarEncabezados_(sh, false);
  }
  return sh;
}

function asegurarEncabezadosHoja_(sh, headers, force) {
  var width = Math.max(sh.getLastColumn(), headers.length);
  var first = width ? sh.getRange(1, 1, 1, width).getValues()[0] : [];
  var missing = force || !first.length || headers.some(function (name, index) {
    return first[index] !== name;
  });
  if (!missing) return;
  sh.clear();
  while (sh.getMaxColumns() < headers.length) sh.insertColumnsAfter(sh.getMaxColumns(), 1);
  if (sh.getMaxColumns() > headers.length) {
    sh.deleteColumns(headers.length + 1, sh.getMaxColumns() - headers.length);
  }
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  formatearEncabezado_(sh, headers);
}

function sheetSeguimiento_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_SEGUIMIENTO);
  if (!sh) sh = ss.insertSheet(SHEET_SEGUIMIENTO);
  asegurarEncabezadosHoja_(sh, SEG_HEADERS, false);
  try { sh.setTabColor("#2F5D22"); } catch (e) {}
  return sh;
}

function sheetHistorial_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_HISTORIAL);
  if (!sh) sh = ss.insertSheet(SHEET_HISTORIAL);
  asegurarEncabezadosHoja_(sh, HIST_HEADERS, false);
  try { sh.setTabColor("#B86F1F"); } catch (e) {}
  return sh;
}

function formatearEncabezado_(sh, headers) {
  sh.setFrozenRows(1);
  sh.setRowHeight(1, 32);
  var head = sh.getRange(1, 1, 1, headers.length);
  head
    .setFontFamily("Arial")
    .setFontSize(9)
    .setFontWeight("bold")
    .setFontColor("#FFFFFF")
    .setBackground("#1F3D2A")
    .setHorizontalAlignment("center")
    .setVerticalAlignment("middle");
}

function asegurarEncabezados_(sh, force) {
  var width = Math.max(sh.getLastColumn(), HEADERS.length);
  var first = width ? sh.getRange(1, 1, 1, width).getValues()[0] : [];
  var missing = force || !first.length || HEADERS.some(function (name, index) {
    return first[index] !== name;
  });
  if (!missing) return;
  var saved = readActas_(sh);
  sh.clear();
  while (sh.getMaxColumns() < HEADERS.length) sh.insertColumnsAfter(sh.getMaxColumns(), 1);
  if (sh.getMaxColumns() > HEADERS.length) {
    sh.deleteColumns(HEADERS.length + 1, sh.getMaxColumns() - HEADERS.length);
  }
  sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
  if (saved.length) writeAll_(sh, dedupeActas_(saved));
  else formatearHoja_(sh);
}

function formatearHoja_(sh) {
  if (!sh) return;
  try { sh.setTabColor("#1F8A3B"); } catch (e) {}
  sh.setFrozenRows(1);
  sh.setRowHeight(1, 36);
  var head = sh.getRange(1, 1, 1, HEADERS.length);
  head.setValues([HEADERS]);
  head
    .setFontFamily("Arial")
    .setFontSize(9)
    .setFontWeight("bold")
    .setFontColor("#FFFFFF")
    .setBackground("#1F3D2A")
    .setHorizontalAlignment("center")
    .setVerticalAlignment("middle")
    .setWrap(true);
  var widths = [118, 92, 58, 200, 86, 84, 120, 160, 170, 100, 78, 64, 88, 52, 52, 58, 78, 78, 300];
  for (var i = 0; i < HEADERS.length; i++) {
    sh.setColumnWidth(i + 1, widths[i] || 90);
  }
  var last = Math.max(sh.getLastRow(), 2);
  var rows = Math.max(last - 1, 1);
  var body = sh.getRange(2, 1, rows, HEADERS.length);
  body
    .setFontFamily("Arial")
    .setFontSize(10)
    .setFontColor("#2C3330")
    .setVerticalAlignment("middle")
    .setWrap(false);
  sh.getRange(2, colIndex_("Fecha"), rows, 2).setHorizontalAlignment("center");
  sh.getRange(2, colIndex_("DNI"), rows, 1).setHorizontalAlignment("center");
  sh.getRange(2, colIndex_("Instrucción"), rows, COUNT_COLS.length + 1).setHorizontalAlignment("center");
  sh.getRange(2, colIndex_("Texto"), rows, 1).setWrap(false);
  sh.getRange(2, 1, Math.max(rows, 400), HEADERS.length)
    .setBorder(true, true, true, true, true, true, "#D7DED8", SpreadsheetApp.BorderStyle.SOLID);
  aplicarZebra_(sh);
  colorearCantidades_(sh);
  try {
    var filter = sh.getFilter();
    if (filter) filter.remove();
    sh.getRange(1, 1, Math.max(sh.getLastRow(), 1), HEADERS.length).createFilter();
  } catch (err) {}
}

function aplicarZebra_(sh) {
  var last = sh.getLastRow();
  if (last < 2) return;
  for (var r = 2; r <= last; r++) {
    sh.getRange(r, 1, 1, HEADERS.length).setBackground(r % 2 === 0 ? "#F7FAF7" : "#FFFFFF");
  }
}

function colorearCantidades_(sh) {
  var last = sh.getLastRow();
  if (last < 2) return;
  var start = colIndex_("Instrucción");
  var end = colIndex_("Acumulado");
  var values = sh.getRange(2, start, last - 1, end - start + 1).getValues();
  var backgrounds = values.map(function (row) {
    return row.map(function (value) {
      var n = Number(value) || 0;
      if (n >= 3) return "#FDECEC";
      if (n === 2) return "#FFF8EB";
      if (n === 1) return "#EAF5EC";
      return null;
    });
  });
  sh.getRange(2, start, last - 1, end - start + 1).setBackgrounds(backgrounds);
}

function pintarCantidades_(sh, fila, conteos, acumulado) {
  var start = colIndex_("Instrucción");
  var colors = COUNT_COLS.map(function (item) {
    var n = Number((conteos && conteos[item.id]) || 0);
    if (n >= 3) return "#FDECEC";
    if (n === 2) return "#FFF8EB";
    if (n === 1) return "#EAF5EC";
    return fila % 2 === 0 ? "#F7FAF7" : "#FFFFFF";
  });
  var maxN = Number(acumulado) || 0;
  colors.push(maxN >= 3 ? "#FDECEC" : maxN === 2 ? "#FFF8EB" : maxN === 1 ? "#EAF5EC" : (fila % 2 === 0 ? "#F7FAF7" : "#FFFFFF"));
  sh.getRange(fila, start, 1, COUNT_COLS.length + 1)
    .setBackgrounds([colors])
    .setHorizontalAlignment("center")
    .setFontWeight("bold");
}

function colIndex_(name) {
  return HEADERS.indexOf(name) + 1;
}

function headerRow_(sh) {
  var lastCol = Math.max(sh.getLastColumn(), 1);
  return sh.getRange(1, 1, 1, lastCol).getValues()[0];
}

function readActas_(sh) {
  if (!sh) return [];
  var last = sh.getLastRow();
  if (last < 2) return [];
  var header = headerRow_(sh);
  var rows = sh.getRange(2, 1, last - 1, header.length).getValues();
  return rows.reduce(function (list, row) {
    var acta = actaDeFila_(header, row);
    if (acta) list.push(acta);
    return list;
  }, []);
}

function dedupeActas_(lista) {
  var seen = {};
  var out = [];
  for (var i = lista.length - 1; i >= 0; i--) {
    var acta = lista[i];
    if (!acta || !acta.id) continue;
    var key = String(acta.id);
    if (seen[key]) continue;
    seen[key] = true;
    out.unshift(acta);
  }
  return out;
}

function leerTodo_(activa) {
  return dedupeActas_(readActas_(activa));
}

function leerDni_(activa, dni) {
  var list = [];
  function tomar(sh) {
    if (!sh) return;
    var last = sh.getLastRow();
    if (last < 2) return;
    var header = headerRow_(sh);
    var values = sh.getRange(2, 1, last - 1, header.length).getValues();
    var col = header.indexOf("DNI");
    if (col < 0) return;
    var wanted = String(dni);
    for (var i = 0; i < values.length; i++) {
      if (String(values[i][col]) !== wanted) continue;
      var acta = actaDeFila_(header, values[i]);
      if (acta) list.push(acta);
    }
  }
  tomar(activa);
  return dedupeActas_(list);
}

function idsMarcados_(acta) {
  if (!acta) return [];
  if (Array.isArray(acta.criterios) && acta.criterios.length) {
    return acta.criterios.map(function (item) { return item && item.id; }).filter(Boolean);
  }
  if (acta.motivoId) {
    return String(acta.motivoId).split(",").map(function (part) { return part.trim(); }).filter(Boolean);
  }
  var label = String(acta.motivoLabel || "");
  if (!label) return [];
  var map = {
    "incumplió la instrucción": "instruccion",
    "llegada tardía": "tardia",
    "inasistencia": "falta",
    "epp y seguridad": "epp",
    "bpa e inocuidad": "bpa",
    "calidad de fruta": "fruta",
    "conducta": "conducta"
  };
  return label.split(",").map(function (part) {
    return map[part.trim().toLowerCase()] || "";
  }).filter(Boolean);
}

function recalcularConteos_(activa, archivo, acta) {
  var conteos = {};
  COUNT_COLS.forEach(function (item) { conteos[item.id] = 0; });
  var dni = acta && acta.trabajador ? String(acta.trabajador.dni || "") : "";
  if (!dni) return conteos;
  var previas = dedupeActas_(readActas_(activa).concat(readActas_(archivo)));
  previas.forEach(function (prev) {
    if (!prev || String(prev.id) === String(acta.id)) return;
    if (!prev.trabajador || String(prev.trabajador.dni) !== dni) return;
    idsMarcados_(prev).forEach(function (id) {
      if (Object.prototype.hasOwnProperty.call(conteos, id)) conteos[id] += 1;
    });
  });
  idsMarcados_(acta).forEach(function (id) {
    if (Object.prototype.hasOwnProperty.call(conteos, id)) conteos[id] += 1;
  });
  return conteos;
}

function guardarFila_(sh, acta) {
  var last = sh.getLastRow();
  var fila = last + 1;
  if (last >= 2) {
    var ids = sh.getRange(2, 1, last - 1, 1).getValues();
    for (var i = 0; i < ids.length; i++) {
      if (String(ids[i][0]) === String(acta.id)) {
        fila = i + 2;
        break;
      }
    }
  }
  var archivo = sheetArchivo_();
  var conteos = recalcularConteos_(sh, archivo, acta);
  var acumulado = acumuladoDe_(conteos);
  acta.conteos = conteos;
  acta.acumulado = acumulado;
  if (acumulado >= 3) acta.tipo = "medida";
  else if (acumulado >= 2) acta.tipo = "critico";
  else acta.tipo = "incidencia";
  var rango = sh.getRange(fila, 1, 1, HEADERS.length);
  rango.setValues([rowFromActa_(acta)]);
  rango
    .setFontFamily("Arial")
    .setFontSize(10)
    .setFontColor("#2C3330")
    .setVerticalAlignment("middle")
    .setBorder(true, true, true, true, false, false, "#D7DED8", SpreadsheetApp.BorderStyle.SOLID);
  rango.setBackground(fila % 2 === 0 ? "#F7FAF7" : "#FFFFFF");
  sh.getRange(fila, colIndex_("Fecha"), 1, 2).setHorizontalAlignment("center");
  sh.getRange(fila, colIndex_("DNI")).setHorizontalAlignment("center");
  pintarCantidades_(sh, fila, conteos, acumulado);
  sh.getRange(fila, colIndex_("Texto")).setWrap(false);
}

function borrarFila_(sh, id) {
  var last = sh.getLastRow();
  if (last < 2) return;
  var ids = sh.getRange(2, 1, last - 1, 1).getValues();
  for (var i = ids.length - 1; i >= 0; i--) {
    if (String(ids[i][0]) === String(id)) sh.deleteRow(i + 2);
  }
}

function numero_(value) {
  var n = Number(value);
  return isFinite(n) && n > 0 ? n : 0;
}

function conteosDe_(acta) {
  var conteos = {};
  COUNT_COLS.forEach(function (item) { conteos[item.id] = 0; });
  var fuente = acta && acta.conteos ? acta.conteos : {};
  COUNT_COLS.forEach(function (item) {
    conteos[item.id] = numero_(fuente[item.id]);
  });
  if (Object.keys(fuente).some(function (key) { return numero_(fuente[key]) > 0; })) return conteos;
  var ids = [];
  if (Array.isArray(acta.criterios)) {
    ids = acta.criterios.map(function (item) { return item && item.id; }).filter(Boolean);
  } else if (acta.motivoId) {
    ids = String(acta.motivoId).split(",").map(function (part) { return part.trim(); }).filter(Boolean);
  }
  ids.forEach(function (id) {
    if (Object.prototype.hasOwnProperty.call(conteos, id)) conteos[id] = Math.max(conteos[id], 1);
  });
  return conteos;
}

function acumuladoDe_(conteos) {
  var max = 0;
  COUNT_COLS.forEach(function (item) {
    var n = numero_(conteos[item.id]);
    if (n > max) max = n;
  });
  return max;
}

function nivelLabel_(acta, acumulado) {
  if (acta && (acta.tipo === "medida" || acta.tipo === "dt")) return "Medida";
  if (acta && (acta.tipo === "critico" || acta.tipo === "escrita")) return "Estado crítico";
  if (acumulado >= 3) return "Medida";
  if (acumulado >= 2) return "Estado crítico";
  return "Incidencia";
}

function actaDeFila_(header, row) {
  function cell(name) {
    var index = header.indexOf(name);
    return index < 0 ? "" : row[index];
  }
  var id = String(cell("Código") || "");
  if (!id) return null;
  var medida = String(cell("Nivel") || cell("Medida") || "");
  var tipo = medida === "Medida" || medida === "Suspensión" ? "medida"
    : medida === "Estado crítico" || medida === "Llamada escrita" ? "critico"
    : "incidencia";
  function marcado(name) {
    var value = cell(name);
    return value === true || value === "SÍ" || value === "SI";
  }
  var conteos = {};
  COUNT_COLS.forEach(function (item) {
    conteos[item.id] = numero_(cell(item.header));
  });
  var acumulado = numero_(cell("Acumulado")) || acumuladoDe_(conteos);
  var nota = textoCorrido_(cell("Descripción"));
  var texto = textoCorrido_(cell("Texto"));
  if (nota && texto.toLowerCase().indexOf(nota.toLowerCase()) === -1) texto = textoCorrido_(texto + " " + nota);
  return {
    id: id,
    fecha: fechaCorta_(cell("Fecha")),
    hora: horaCorta_(cell("Hora")),
    tipo: tipo,
    motivoLabel: String(cell("Incidencia") || cell("Motivo") || ""),
    conteos: conteos,
    acumulado: acumulado,
    descripcion: "",
    texto: texto,
    trabajador: {
      nombre: String(cell("Trabajador") || ""),
      dni: String(cell("DNI") || ""),
      cargo: String(cell("Cargo") || "")
    },
    supervisor: {
      nombre: String(cell("Responsable") || ""),
      dni: String(cell("DNI responsable") || "")
    },
    columnas: {
      llamada: marcado("Llamada") || acumulado >= 1,
      escrita: marcado("Carta") || acumulado >= 2,
      dt: marcado("DT") || acumulado >= 3
    },
    progreso: {
      llamada: marcado("Llamada") || acumulado >= 1,
      escrita: marcado("Carta") || acumulado >= 2,
      dt: marcado("DT") || acumulado >= 3
    }
  };
}

function writeAll_(sh, actas) {
  var clean = dedupeActas_(actas || []);
  var last = Math.max(sh.getLastRow(), clean.length + 1);
  if (last > 1) {
    sh.getRange(2, 1, last - 1, HEADERS.length).clearContent().setBackground(null);
  }
  if (!clean.length) {
    formatearHoja_(sh);
    return;
  }
  var rows = clean.map(rowFromActa_);
  sh.getRange(2, 1, clean.length, HEADERS.length).setValues(rows);
  formatearHoja_(sh);
  for (var i = 0; i < clean.length; i++) {
    var conteos = conteosDe_(clean[i]);
    pintarCantidades_(sh, i + 2, conteos, acumuladoDe_(conteos));
  }
}

function rowFromActa_(acta) {
  var trabajador = acta.trabajador || {};
  var responsable = acta.supervisor || {};
  var conteos = conteosDe_(acta);
  var acumulado = acumuladoDe_(conteos);
  return [
    acta.id || "",
    acta.fecha || "",
    acta.hora || "",
    trabajador.nombre || "",
    trabajador.dni || "",
    trabajador.cargo || "",
    nivelLabel_(acta, acumulado),
    acta.motivoLabel || "",
    responsable.nombre || "",
    responsable.dni || ""
  ].concat(COUNT_COLS.map(function (item) {
    return numero_(conteos[item.id]) || "";
  })).concat([
    acumulado || "",
    textoFinal_(acta)
  ]);
}

function fechaCorta_(value) {
  if (Object.prototype.toString.call(value) === "[object Date]" && !isNaN(value.getTime())) {
    return Utilities.formatDate(value, "America/Lima", "dd/MM/yyyy");
  }
  return String(value || "");
}

function horaCorta_(value) {
  if (Object.prototype.toString.call(value) === "[object Date]" && !isNaN(value.getTime())) {
    return Utilities.formatDate(value, "America/Lima", "HH:mm");
  }
  var text = String(value || "");
  var match = text.match(/(\d{1,2}):(\d{2})/);
  if (!match) return text;
  return ("0" + match[1]).slice(-2) + ":" + match[2];
}

function textoFinal_(acta) {
  var texto = textoCorrido_(acta.texto);
  var nota = textoCorrido_(acta.descripcion);
  if (!nota || texto.toLowerCase().indexOf(nota.toLowerCase()) !== -1) return texto;
  return textoCorrido_(texto + " " + nota);
}

function textoCorrido_(text) {
  return String(text || "").replace(/\s*\n+\s*/g, " ").replace(/\s{2,}/g, " ").trim();
}

function nowStamp_() {
  return Utilities.formatDate(new Date(), "America/Lima", "dd/MM/yyyy HH:mm");
}

function fechaAtencionFmt_(value) {
  var s = String(value || "").trim();
  var iso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return iso[3] + "/" + iso[2] + "/" + iso[1];
  return s;
}

function fechaAtencionIso_(value) {
  var s = String(value || "").trim();
  var iso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return s;
  var dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmy) {
    return dmy[3] + "-" + ("0" + dmy[2]).slice(-2) + "-" + ("0" + dmy[1]).slice(-2);
  }
  return "";
}

function estadoLabel_(id) {
  var map = {
    pendiente: "Pendiente",
    revision: "En revisión",
    seguimiento: "En revisión",
    atendida: "En revisión",
    cerrada: "Cerrada"
  };
  return map[String(id || "")] || String(id || "Pendiente");
}

function normEstadoApi_(id) {
  var s = String(id || "pendiente");
  if (s === "seguimiento" || s === "atendida") return "revision";
  if (s === "revision" || s === "cerrada" || s === "pendiente") return s;
  return "pendiente";
}

function leerSeguimientoMap_() {
  var sh = sheetSeguimiento_();
  var last = sh.getLastRow();
  var map = {};
  if (last < 2) return map;
  var values = sh.getRange(2, 1, last - 1, SEG_HEADERS.length).getValues();
  for (var i = 0; i < values.length; i++) {
    var id = String(values[i][0] || "");
    if (!id) continue;
    map[id] = {
      estado: normEstadoApi_(values[i][1] || "pendiente"),
      accion: String(values[i][2] || ""),
      fechaAtencion: fechaAtencionIso_(values[i][3]),
      observacion: String(values[i][4] || ""),
      actualizado: String(values[i][5] || ""),
      usuario: String(values[i][6] || "")
    };
  }
  return map;
}

function leerHistorialMap_() {
  var sh = sheetHistorial_();
  var last = sh.getLastRow();
  var map = {};
  if (last < 2) return map;
  var values = sh.getRange(2, 1, last - 1, HIST_HEADERS.length).getValues();
  for (var i = values.length - 1; i >= 0; i--) {
    var codigo = String(values[i][1] || "");
    if (!codigo) continue;
    if (!map[codigo]) map[codigo] = [];
    map[codigo].push({
      id: String(values[i][0] || ""),
      when: String(values[i][2] || ""),
      estado: String(values[i][3] || ""),
      accion: String(values[i][4] || ""),
      fechaAtencion: String(values[i][5] || ""),
      observacion: String(values[i][6] || ""),
      text: String(values[i][7] || ""),
      usuario: String(values[i][8] || "")
    });
  }
  Object.keys(map).forEach(function (key) {
    map[key] = map[key].slice(0, 40);
  });
  return map;
}

function upsertSeguimiento_(payload) {
  var sh = sheetSeguimiento_();
  var id = String(payload.id || "");
  var last = sh.getLastRow();
  var fila = last + 1;
  if (last >= 2) {
    var ids = sh.getRange(2, 1, last - 1, 1).getValues();
    for (var i = 0; i < ids.length; i++) {
      if (String(ids[i][0]) === id) {
        fila = i + 2;
        break;
      }
    }
  }
  var row = [[
    id,
    String(payload.estado || "pendiente"),
    String(payload.accion || ""),
    fechaAtencionFmt_(payload.fechaAtencion),
    textoCorrido_(payload.observacion),
    String(payload.when || nowStamp_()),
    String(payload.usuario || "")
  ]];
  var rango = sh.getRange(fila, 1, 1, SEG_HEADERS.length);
  rango.setValues(row);
  rango
    .setFontFamily("Arial")
    .setFontSize(10)
    .setVerticalAlignment("middle")
    .setBorder(true, true, true, true, false, false, "#D7DED8", SpreadsheetApp.BorderStyle.SOLID);
  rango.setBackground(fila % 2 === 0 ? "#F7FAF7" : "#FFFFFF");
}

function appendHistorial_(payload) {
  var sh = sheetHistorial_();
  var idEv = String(payload.eventId || ("H-" + Utilities.getUuid().replace(/-/g, "").slice(0, 12)));
  var estado = String(payload.estado || "pendiente");
  var accion = String(payload.accion || "");
  var obs = textoCorrido_(payload.observacion);
  var texto = textoCorrido_(payload.text) ||
    (estadoLabel_(estado) + " · " + accion + (obs ? " — " + obs : ""));
  var fila = sh.getLastRow() + 1;
  if (fila < 2) fila = 2;
  var row = [[
    idEv,
    String(payload.id || ""),
    String(payload.when || nowStamp_()),
    estado,
    accion,
    fechaAtencionFmt_(payload.fechaAtencion),
    obs,
    texto,
    String(payload.usuario || "")
  ]];
  var rango = sh.getRange(fila, 1, 1, HIST_HEADERS.length);
  rango.setValues(row);
  rango
    .setFontFamily("Arial")
    .setFontSize(10)
    .setVerticalAlignment("middle")
    .setBorder(true, true, true, true, false, false, "#D7DED8", SpreadsheetApp.BorderStyle.SOLID);
  rango.setBackground(fila % 2 === 0 ? "#FFF8F0" : "#FFFFFF");
  return idEv;
}

var FLUJO_NEXT_ = {
  pendiente: { revision: 1, cerrada: 1 },
  revision: { revision: 1, cerrada: 1 },
  cerrada: { cerrada: 1 }
};

function validarSeguimientoApi_(prevEstado, body) {
  var from = normEstadoApi_(prevEstado);
  var to = normEstadoApi_(body.estado);
  var accion = String(body.accion || "");
  var obs = textoCorrido_(body.observacion);
  var fecha = String(body.fechaAtencion || "");
  if (from === "cerrada" && to !== "cerrada") {
    return "El caso cerrado no puede regresar a otro estado.";
  }
  if (from === "cerrada") {
    return "El caso ya está cerrado. No se puede modificar.";
  }
  if (to === "pendiente") {
    return "Pendiente es automático. Elija En revisión o Cerrada.";
  }
  if (!FLUJO_NEXT_[from] || !FLUJO_NEXT_[from][to]) {
    return "Transición no permitida: " + from + " → " + to;
  }
  if (!accion) return "Falta acción tomada.";
  if (to === "cerrada" && accion !== "Cierre del caso") {
    return "Para cerrar, la acción debe ser Cierre del caso.";
  }
  if (accion === "Cierre del caso") to = "cerrada";
  if (to === "revision" || to === "cerrada") {
    if (!obs) return "Observación obligatoria para avanzar.";
  }
  if (to === "cerrada") {
    if (!fecha) return "Fecha de atención obligatoria.";
  }
  body.estado = to;
  if (to === "cerrada") body.accion = "Cierre del caso";
  return "";
}

function guardarSeguimiento_(body) {
  var id = String(body.id || "");
  if (!id) return { ok: false, error: "Falta id" };
  var map = leerSeguimientoMap_();
  var prev = map[id] || { estado: "pendiente" };
  var err = validarSeguimientoApi_(prev.estado, body);
  if (err) return { ok: false, error: err };
  var when = String(body.when || nowStamp_());
  var payload = {
    id: id,
    estado: String(body.estado || "pendiente"),
    accion: String(body.accion || ""),
    fechaAtencion: String(body.fechaAtencion || ""),
    observacion: textoCorrido_(body.observacion),
    when: when,
    usuario: String(body.usuario || ""),
    text: textoCorrido_(body.text)
  };
  upsertSeguimiento_(payload);
  var eventId = appendHistorial_(payload);
  return {
    ok: true,
    id: id,
    eventId: eventId,
    when: when,
    case: {
      estado: payload.estado,
      accion: payload.accion,
      fechaAtencion: fechaAtencionIso_(payload.fechaAtencion),
      observacion: payload.observacion,
      actualizado: when,
      usuario: payload.usuario
    }
  };
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function json_(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

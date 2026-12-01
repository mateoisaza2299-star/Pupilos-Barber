import { formatPrecio, formatDuracion, enlaceWhatsapp } from "./config.js";
import { clienteAdmin, filaRpc } from "./supabase.js";
import { mensajeCita } from "./mensajes.js";
import { traducir, celularValido, nombreValido } from "./errores.js";
import { hoyISO, sumarDias, fechaLegible, horaLegible, lunesDe, diaSemanaISO, hhmmCorto } from "./tiempo.js";
import { nodo, fotoSegura } from "./dom.js";

const DIAS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const SEMANA = [
  { dia: 1, nombre: "Lunes" },
  { dia: 2, nombre: "Martes" },
  { dia: 3, nombre: "Miércoles" },
  { dia: 4, nombre: "Jueves" },
  { dia: 5, nombre: "Viernes" },
  { dia: 6, nombre: "Sábado" },
  { dia: 7, nombre: "Domingo" }
];
const NAV = [
  ["agenda", "Agenda"],
  ["reservas", "Reservas"],
  ["horario", "Horario"],
  ["servicios", "Servicios"],
  ["resumen", "Resumen"],
  ["ajustes", "Ajustes"]
];
const PASOS = [10, 15, 20, 30, 45, 60, 90, 120];
const ANTES = [0, 30, 60, 120, 180, 360, 720, 1440];
const DIAS_MAX = [7, 14, 30, 60, 90];
const CANCELAR = [0, 30, 60, 120, 180, 360, 720, 1440, 2880];

const estado = {
  db: null,
  config: null,
  servicios: [],
  horario: [],
  reservas: [],
  nav: "agenda",
  agendaFecha: "",
  agendaModo: "dia",
  periodo: "7",
  conocidas: null,
  nuevas: 0,
  recien: new Map(),
  marca: Date.now(),
  ajustesFoto: ""
};

function fail(mensaje) {
  const caja = document.querySelector("[data-pa-error]");
  if (!caja) return;
  caja.hidden = !mensaje;
  caja.textContent = mensaje || "";
}

function toast(texto, bien) {
  const caja = document.querySelector("[data-toast]");
  if (!caja) return;
  caja.hidden = !texto;
  caja.textContent = texto || "";
  caja.classList.toggle("ok", bien !== false);
  caja.classList.toggle("form-error", bien === false);
  window.clearTimeout(toast.timer);
  if (texto) toast.timer = window.setTimeout(() => { caja.hidden = true; }, 4200);
}

function etiquetaEstado(valor) {
  return { pendiente: "Pendiente", confirmada: "Confirmada", completada: "Completada", cancelada: "Cancelada", no_asistio: "No asistió" }[valor] || valor;
}

function nombreServicio(reserva) {
  return reserva.servicio_nombre || (estado.servicios.find((item) => item.id === reserva.servicio_id) || {}).nombre || "";
}

function precioDe(reserva) {
  if (reserva && reserva.precio != null && reserva.precio !== "") return formatPrecio(reserva.precio);
  const servicio = estado.servicios.find((item) => item.id === reserva.servicio_id);
  return servicio ? formatPrecio(servicio.precio) : "";
}

function digitos(valor) {
  let numero = String(valor || "").replace(/\D/g, "");
  if (numero.startsWith("57") && numero.length === 12) numero = numero.slice(2);
  return numero;
}

function minutosDeHora(valor) {
  const coincidencia = /^(\d{1,2}):(\d{2})/.exec(String(valor || ""));
  if (!coincidencia) return null;
  return Number(coincidencia[1]) * 60 + Number(coincidencia[2]);
}

function preguntar(texto, si, no) {
  const capa = document.querySelector("[data-confirmar]");
  const copia = document.querySelector("[data-confirmar-texto]");
  const botonSi = document.querySelector("[data-confirmar-si]");
  const botonNo = document.querySelector("[data-confirmar-no]");
  if (!capa || !copia || !botonSi || !botonNo) return Promise.resolve(window.confirm(texto));
  copia.textContent = texto;
  botonSi.textContent = si || "Sí";
  botonNo.textContent = no || "No";
  capa.hidden = false;
  botonSi.focus();
  return new Promise((resolve) => {
    const cerrar = (valor) => {
      capa.hidden = true;
      botonSi.removeEventListener("click", alSi);
      botonNo.removeEventListener("click", alNo);
      resolve(valor);
    };
    const alSi = () => cerrar(true);
    const alNo = () => cerrar(false);
    botonSi.addEventListener("click", alSi);
    botonNo.addEventListener("click", alNo);
  });
}

function llenarSelect(select, opciones, valor) {
  if (!select) return;
  select.replaceChildren();
  opciones.forEach((opcion) => {
    const nodoOpcion = document.createElement("option");
    nodoOpcion.value = opcion.valor;
    nodoOpcion.textContent = opcion.texto;
    select.appendChild(nodoOpcion);
  });
  if (valor != null) select.value = String(valor);
}

function titulo() {
  document.title = (estado.nuevas ? "(" + estado.nuevas + ") " : "") + "Panel — Pupilos Barber";
}

function pintarContador() {
  document.querySelectorAll("[data-vista='reservas']").forEach((boton) => {
    let marca = boton.querySelector("[data-nuevas]");
    if (!estado.nuevas) {
      if (marca) marca.remove();
      return;
    }
    if (!marca) {
      marca = nodo("span", "pa-badge", "");
      marca.dataset.nuevas = "1";
      boton.appendChild(marca);
    }
    marca.textContent = String(estado.nuevas);
  });
}

async function abrir(nav) {
  if (nav !== estado.nav && document.querySelector("[data-ajustes-aviso]:not([hidden])")) {
    const ok = await preguntar("Tienes cambios sin guardar. ¿Salir de esta pantalla?", "Salir", "Quedarme");
    if (!ok) return;
    pintarAjustes();
  }
  estado.nav = nav;
  document.querySelectorAll("[data-panel]").forEach((panel) => {
    panel.hidden = panel.dataset.panel !== nav;
  });
  document.querySelectorAll("[data-vista]").forEach((boton) => {
    if (boton.dataset.vista === nav) boton.setAttribute("aria-current", "page");
    else boton.removeAttribute("aria-current");
  });
  if (nav === "reservas") {
    estado.nuevas = 0;
    const aviso = document.querySelector("[data-llegada]");
    if (aviso) aviso.hidden = true;
    titulo();
    pintarContador();
  }
  if (nav === "agenda") pintarAgenda();
  if (nav === "reservas") pintarReservas();
  if (nav === "horario") pintarHorario();
  if (nav === "servicios") pintarServicios();
  if (nav === "resumen") cargarResumen();
  if (nav === "ajustes") pintarAjustes();
}

function montarNav() {
  document.querySelectorAll("[data-nav]").forEach((nav) => {
    nav.replaceChildren();
    NAV.forEach(([id, texto]) => {
      const boton = nodo("button", "tb", texto);
      boton.type = "button";
      boton.dataset.vista = id;
      boton.addEventListener("click", () => abrir(id));
      nav.appendChild(boton);
    });
  });
  abrir("agenda");
}

async function cargarBase() {
  const db = estado.db;
  const [config, servicios, horario] = await Promise.all([
    db.from("config").select("*").eq("id", 1).limit(1),
    db.from("servicios").select("*").order("orden"),
    db.from("horario_local").select("*").order("dia")
  ]);
  if (config.error || servicios.error || horario.error) throw config.error || servicios.error || horario.error;
  estado.config = (config.data && config.data[0]) || null;
  estado.servicios = servicios.data || [];
  estado.horario = horario.data || [];
}

async function cargarReservas(anunciar) {
  const { data, error } = await estado.db.from("reservas").select("*").order("fecha", { ascending: false }).order("hora").limit(800);
  if (error) {
    fail("No pudimos cargar las reservas.");
    return;
  }
  const anteriores = estado.conocidas;
  estado.reservas = data || [];
  if (anunciar && anteriores) {
    const nuevas = estado.reservas.filter((item) => !anteriores.has(item.id) && item.origen !== "panel");
    if (nuevas.length) avisarNuevas(nuevas);
  }
  estado.conocidas = new Set(estado.reservas.map((item) => item.id));
  titulo();
  if (estado.nav === "agenda") pintarAgenda();
  if (estado.nav === "reservas") pintarReservas();
}

function avisarNuevas(nuevas) {
  const ahora = Date.now();
  nuevas.forEach((reserva) => estado.recien.set(reserva.id, ahora));
  estado.nuevas += nuevas.length;
  const aviso = document.querySelector("[data-llegada]");
  if (aviso) {
    aviso.hidden = false;
    aviso.textContent = "Llegó una reserva nueva";
  }
  titulo();
  pintarContador();
  window.setTimeout(() => {
    if (aviso && estado.nav !== "reservas") aviso.hidden = true;
  }, 8000);
}

function reservasEn(fecha) {
  return estado.reservas
    .filter((item) => item.fecha === fecha)
    .sort((a, b) => String(a.hora || "").localeCompare(String(b.hora || "")));
}

function pintarAgenda() {
  const host = document.querySelector("[data-agenda]");
  if (!host) return;
  const fechaInput = document.querySelector("[data-agenda-fecha]");
  if (!estado.agendaFecha) estado.agendaFecha = hoyISO();
  if (fechaInput && fechaInput.value !== estado.agendaFecha) fechaInput.value = estado.agendaFecha;
  host.replaceChildren();
  host.appendChild(nodo("h2", "solo-impresion", "Agenda del " + fechaLegible(estado.agendaFecha) + " — Pupilos Barber"));
  if (estado.agendaModo === "semana") pintarSemana(host);
  else pintarDia(host);
}

function tarjetaCita(reserva) {
  const boton = nodo("button", "bloque estado-" + reserva.estado, "");
  boton.type = "button";
  boton.append(
    nodo("strong", null, horaLegible(reserva.hora) + " · " + reserva.nombre),
    nodo("span", null, [nombreServicio(reserva), precioDe(reserva), etiquetaEstado(reserva.estado)].filter(Boolean).join(" · "))
  );
  boton.addEventListener("click", () => abrirCita(reserva));
  return boton;
}

function pintarDia(host) {
  const citas = reservasEn(estado.agendaFecha);
  if (!citas.length) {
    host.appendChild(nodo("p", "mu", "No hay citas este día."));
    return;
  }
  const lista = nodo("div");
  citas.forEach((reserva) => lista.appendChild(tarjetaCita(reserva)));
  host.appendChild(lista);
}

function pintarSemana(host) {
  const inicio = lunesDe(estado.agendaFecha);
  const scroll = nodo("div", "semana-scroll");
  const grilla = nodo("div", "semana");
  for (let i = 0; i < 7; i += 1) {
    const fecha = sumarDias(inicio, i);
    const col = nodo("div", "semana-col");
    const tituloBtn = nodo("button", "btn o sm", DIAS[diaSemanaISO(fecha)] + " " + Number(fecha.slice(8)));
    tituloBtn.type = "button";
    tituloBtn.addEventListener("click", () => {
      estado.agendaFecha = fecha;
      estado.agendaModo = "dia";
      document.querySelectorAll("[data-agenda-modo]").forEach((boton) => {
        boton.setAttribute("aria-pressed", boton.dataset.agendaModo === "dia" ? "true" : "false");
      });
      pintarAgenda();
    });
    col.appendChild(tituloBtn);
    const citas = reservasEn(fecha);
    if (!citas.length) col.appendChild(nodo("p", "mu", "Sin citas"));
    citas.forEach((reserva) => col.appendChild(tarjetaCita(reserva)));
    grilla.appendChild(col);
  }
  scroll.appendChild(grilla);
  host.appendChild(scroll);
}

function abrirCita(reserva) {
  const modal = document.querySelector("[data-cita-modal]");
  const cuerpo = document.querySelector("[data-cita-cuerpo]");
  if (!modal || !cuerpo) return;
  const datos = nodo("div");
  datos.append(
    nodo("h3", null, reserva.nombre),
    nodo("p", null, digitos(reserva.telefono)),
    nodo("p", null, [nombreServicio(reserva), precioDe(reserva), formatDuracion(reserva.duracion_min)].filter(Boolean).join(" · ")),
    nodo("p", null, fechaLegible(reserva.fecha) + " · " + horaLegible(reserva.hora)),
    nodo("p", "cita-estado", etiquetaEstado(reserva.estado) + (reserva.origen === "panel" ? " · creada en el panel" : ""))
  );
  if (String(reserva.notas || "").trim()) datos.appendChild(nodo("p", "mu", reserva.notas));
  cuerpo.replaceChildren(datos, accionesDe(reserva));
  modal.hidden = false;
}

function accionesDe(reserva) {
  const caja = nodo("div", "row");
  const poner = (texto, accion, clase) => {
    const boton = nodo("button", "btn sm " + (clase || "o"), texto);
    boton.type = "button";
    boton.addEventListener("click", () => ejecutar(reserva, accion, boton));
    caja.appendChild(boton);
  };
  const activa = reserva.estado === "pendiente" || reserva.estado === "confirmada";
  if (reserva.estado === "pendiente") poner("Confirmar", "confirmar", "bl");
  if (activa) poner("Marcar completada", "completada", "bl");
  if (activa) poner("No asistió", "no_asistio", "o");
  if (activa) poner("Cancelar", "cancelar", "peligro");
  const texto = mensajeCita({
    estado: reserva.estado,
    nombre: reserva.nombre,
    servicio: nombreServicio(reserva),
    fecha: reserva.fecha,
    hora: reserva.hora,
    token: reserva.token
  });
  const href = enlaceWhatsapp(reserva.telefono, texto);
  if (href && reserva.estado !== "completada") {
    const enlace = nodo("a", "btn sm", "Avisar por WhatsApp");
    enlace.href = href;
    enlace.target = "_blank";
    enlace.rel = "noopener";
    enlace.addEventListener("click", () => marcarAvisado(reserva));
    caja.appendChild(enlace);
  }
  if ((activa || reserva.estado === "cancelada") && !reserva.avisado) {
    caja.appendChild(nodo("span", "falta-avisar", "Falta avisar"));
  }
  return caja;
}

async function ejecutar(reserva, accion, boton) {
  if (accion === "cancelar") {
    const ok = await preguntar("¿Cancelar la cita de " + reserva.nombre + "?", "Cancelar cita", "Volver");
    if (!ok) return;
  }
  if (boton) boton.disabled = true;
  try {
    const mapa = { confirmar: "confirmada", completada: "completada", no_asistio: "no_asistio", cancelar: "cancelada" };
    const campos = { estado: mapa[accion] || accion };
    if (accion === "cancelar") campos.avisado = false;
    const { error } = await estado.db.from("reservas").update(campos).eq("id", reserva.id);
    if (error) throw error;
    Object.assign(reserva, campos);
    fail("");
    const modal = document.querySelector("[data-cita-modal]");
    if (modal) modal.hidden = true;
    pintarAgenda();
    if (estado.nav === "reservas") pintarReservas();
  } catch (error) {
    fail(traducir(error));
  } finally {
    if (boton) boton.disabled = false;
  }
}

async function marcarAvisado(reserva) {
  const { error } = await estado.db.from("reservas").update({ avisado: true }).eq("id", reserva.id);
  if (error) {
    fail("No se pudo marcar el aviso.");
    return;
  }
  reserva.avisado = true;
  if (estado.nav === "agenda") pintarAgenda();
  if (estado.nav === "reservas") pintarReservas();
  const modal = document.querySelector("[data-cita-modal]");
  if (modal && !modal.hidden) abrirCita(reserva);
}

function reservasFiltradas() {
  const texto = String((document.querySelector("[data-buscar]") || {}).value || "").trim().toLowerCase();
  const numeros = texto.replace(/\D/g, "");
  const desde = (document.querySelector("[data-filtro-desde]") || {}).value || "";
  const hasta = (document.querySelector("[data-filtro-hasta]") || {}).value || "";
  const situacion = (document.querySelector("[data-filtro-estado]") || {}).value || "";
  const servicio = (document.querySelector("[data-filtro-servicio]") || {}).value || "";
  return estado.reservas.filter((item) => {
    if (desde && item.fecha < desde) return false;
    if (hasta && item.fecha > hasta) return false;
    if (situacion && item.estado !== situacion) return false;
    if (servicio && item.servicio_id !== servicio) return false;
    if (!texto) return true;
    const nombre = String(item.nombre || "").toLowerCase();
    const tel = digitos(item.telefono);
    const numero = String(item.numero || "").toLowerCase();
    return nombre.includes(texto) || numero.includes(texto) || (numeros && tel.includes(numeros));
  });
}

function pintarReservas() {
  const host = document.querySelector("[data-reservas-lista]");
  const panel = document.querySelector("[data-panel=reservas]");
  if (!host || !panel || panel.hidden) return;
  const servicio = document.querySelector("[data-filtro-servicio]");
  const situacion = document.querySelector("[data-filtro-estado]");
  if (servicio && servicio.options.length <= 1) {
    const actual = servicio.value;
    llenarSelect(servicio, [{ valor: "", texto: "Todos los servicios" }, ...estado.servicios.map((item) => ({ valor: item.id, texto: item.nombre }))], actual);
  }
  if (situacion && situacion.options.length <= 1) {
    llenarSelect(situacion, ["", "pendiente", "confirmada", "completada", "cancelada", "no_asistio"].map((valor) => ({
      valor,
      texto: valor ? etiquetaEstado(valor) : "Todos los estados"
    })));
  }
  host.replaceChildren();
  const filas = reservasFiltradas();
  if (!filas.length) {
    host.appendChild(nodo("p", "mu", estado.reservas.length ? "Nadie coincide con ese filtro." : "Aún no hay citas."));
    return;
  }
  filas.forEach((reserva) => {
    const reciente = estado.recien.get(reserva.id) && Date.now() - estado.recien.get(reserva.id) < 8000;
    const card = nodo("article", "pa-cita estado-" + reserva.estado + (reciente ? " is-nueva" : ""));
    card.append(
      nodo("h3", null, reserva.nombre),
      nodo("p", null, "N.º " + (reserva.numero || "") + " · " + digitos(reserva.telefono)),
      nodo("p", null, fechaLegible(reserva.fecha) + " · " + horaLegible(reserva.hora)),
      nodo("p", null, [nombreServicio(reserva), precioDe(reserva), formatDuracion(reserva.duracion_min), etiquetaEstado(reserva.estado)].filter(Boolean).join(" · ")),
      accionesDe(reserva)
    );
    host.appendChild(card);
  });
}

async function exportarCsv() {
  const ok = await preguntar("Esta exportación contiene datos personales. ¿Descargarla?", "Descargar", "Cancelar");
  if (!ok) return;
  const filas = reservasFiltradas();
  const encabezado = ["numero", "fecha", "hora", "nombre", "celular", "servicio", "precio", "estado", "origen", "avisado"];
  const lineas = [encabezado.join(",")];
  filas.forEach((reserva) => {
    const valores = [reserva.numero, reserva.fecha, String(reserva.hora || "").slice(0, 5), reserva.nombre, digitos(reserva.telefono), nombreServicio(reserva), reserva.precio, reserva.estado, reserva.origen, reserva.avisado ? "si" : "no"];
    lineas.push(valores.map((valor) => /[",\n]/.test(String(valor ?? "")) ? '"' + String(valor).replace(/"/g, '""') + '"' : String(valor ?? "")).join(","));
  });
  const blob = new Blob([lineas.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const enlace = nodo("a");
  enlace.href = url;
  enlace.download = "reservas-pupilos.csv";
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function pintarHorario() {
  const valor = document.querySelector("[data-cap-valor]");
  if (valor) valor.textContent = String(Math.min(50, Math.max(1, Number(estado.config && estado.config.capacidad) || 1)));
  const host = document.querySelector("[data-horario-dias]");
  if (!host) return;
  host.replaceChildren();
  SEMANA.forEach((item) => {
    const fila = (estado.horario || []).find((dia) => Number(dia.dia) === item.dia) || {
      dia: item.dia, abre: "09:00", cierra: "19:00", descanso_inicio: "", descanso_fin: "", activo: item.dia !== 7
    };
    const card = nodo("article", "horario-dia" + (fila.activo === false ? " is-off" : ""));
    card.dataset.dia = String(item.dia);
    const cabeza = nodo("div", "it");
    cabeza.appendChild(nodo("h3", null, item.nombre));
    const abierto = document.createElement("input");
    abierto.type = "checkbox";
    abierto.checked = fila.activo !== false;
    abierto.setAttribute("aria-label", item.nombre + " abierto");
    const label = nodo("label");
    label.append(abierto, document.createTextNode(" Abierto"));
    cabeza.appendChild(label);
    const horas = nodo("div", "horario-horas");
    const campo = (nombre, etiqueta, valorHora) => {
      const input = document.createElement("input");
      input.type = "time";
      input.name = nombre;
      input.value = hhmmCorto(valorHora);
      const lab = nodo("label", "campo");
      lab.append(nodo("span", null, etiqueta), input);
      return lab;
    };
    horas.append(
      campo("abre", "Apertura", fila.abre),
      campo("cierra", "Cierre", fila.cierra),
      campo("descanso_inicio", "Descanso desde", fila.descanso_inicio),
      campo("descanso_fin", "Descanso hasta", fila.descanso_fin)
    );
    abierto.addEventListener("change", () => card.classList.toggle("is-off", !abierto.checked));
    card.append(cabeza, horas);
    host.appendChild(card);
  });
}

function leerDia(card) {
  const toma = (nombre) => {
    const input = card.querySelector("[name=" + nombre + "]");
    return input && input.value ? input.value : "";
  };
  return {
    dia: Number(card.dataset.dia),
    activo: Boolean(card.querySelector("input[type=checkbox]") && card.querySelector("input[type=checkbox]").checked),
    abre: toma("abre"),
    cierra: toma("cierra"),
    descanso_inicio: toma("descanso_inicio"),
    descanso_fin: toma("descanso_fin")
  };
}

function validarDia(fila, nombre) {
  const abre = minutosDeHora(fila.abre);
  const cierra = minutosDeHora(fila.cierra);
  if (abre == null || cierra == null) return nombre + ": completa apertura y cierre.";
  if (cierra <= abre) return nombre + ": el cierre tiene que ser después de la apertura.";
  const tieneInicio = Boolean(fila.descanso_inicio);
  const tieneFin = Boolean(fila.descanso_fin);
  if (tieneInicio !== tieneFin) return nombre + ": el descanso necesita inicio y fin, o ninguno.";
  if (!tieneInicio) return "";
  const ini = minutosDeHora(fila.descanso_inicio);
  const fin = minutosDeHora(fila.descanso_fin);
  if (ini == null || fin == null || fin <= ini) return nombre + ": el descanso termina después de empezar.";
  if (ini < abre || fin > cierra) return nombre + ": el descanso tiene que quedar dentro del horario.";
  return "";
}

async function guardarCapacidad(delta) {
  const caja = document.querySelector("[data-cap-valor]");
  const actual = Math.min(50, Math.max(1, Number(caja && caja.textContent) || 1));
  const siguiente = Math.min(50, Math.max(1, actual + delta));
  if (caja) caja.textContent = String(siguiente);
  const { error } = await estado.db.from("config").update({ capacidad: siguiente }).eq("id", 1);
  if (error) {
    if (caja) caja.textContent = String(actual);
    toast("No se pudo guardar la capacidad.", false);
    return;
  }
  if (estado.config) estado.config.capacidad = siguiente;
  toast("Capacidad guardada.");
}

async function guardarHorario() {
  const cards = [...document.querySelectorAll("[data-horario-dias] [data-dia]")];
  const filas = cards.map(leerDia);
  for (const fila of filas) {
    const nombre = (SEMANA.find((item) => item.dia === fila.dia) || {}).nombre || "Día";
    const aviso = validarDia(fila, nombre);
    if (aviso) {
      toast(aviso, false);
      return;
    }
  }
  for (const fila of filas) {
    const payload = {
      dia: fila.dia,
      abre: fila.abre,
      cierra: fila.cierra,
      descanso_inicio: fila.descanso_inicio || null,
      descanso_fin: fila.descanso_fin || null,
      activo: fila.activo
    };
    const { error } = await estado.db.from("horario_local").upsert(payload, { onConflict: "dia" });
    if (error) {
      toast("No se pudo guardar el horario.", false);
      return;
    }
    const actual = estado.horario.find((item) => Number(item.dia) === fila.dia);
    if (actual) Object.assign(actual, payload);
    else estado.horario.push(payload);
  }
  toast("Horario guardado.");
}

function pintarServicios() {
  const host = document.querySelector("[data-servicios]");
  if (!host) return;
  host.replaceChildren();
  const lista = estado.servicios.slice().sort((a, b) => (Number(a.orden) || 0) - (Number(b.orden) || 0));
  if (!lista.length) {
    host.appendChild(nodo("p", "mu", "Aún no hay servicios."));
    return;
  }
  lista.forEach((servicio) => {
    const activo = servicio.activo !== false;
    const fila = nodo("article", "servicio-fila pa-cita");
    const src = fotoSegura(servicio.foto);
    if (src) {
      const img = document.createElement("img");
      img.className = "servicio-mini";
      img.alt = "";
      img.src = src;
      fila.appendChild(img);
    } else fila.appendChild(nodo("span", "servicio-mini"));
    const cuerpo = nodo("div");
    cuerpo.append(
      nodo("p", null, servicio.nombre),
      nodo("p", "mu", [servicio.categoria, formatPrecio(servicio.precio) || "Sin precio", formatDuracion(servicio.duracion_min), activo ? "Visible" : "Oculto"].filter(Boolean).join(" · "))
    );
    const acciones = nodo("div", "row");
    const editar = nodo("button", "btn o sm", "Editar");
    editar.type = "button";
    editar.addEventListener("click", () => abrirServicio(servicio));
    const alternar = nodo("button", "btn o sm", activo ? "Desactivar" : "Activar");
    alternar.type = "button";
    alternar.addEventListener("click", () => cambiarActivo(servicio));
    acciones.append(editar, alternar);
    fila.append(cuerpo, acciones);
    host.appendChild(fila);
  });
}

function abrirServicio(servicio) {
  const form = document.querySelector("[data-servicio-form]");
  const modal = document.querySelector("[data-servicio-modal]");
  if (!form || !modal) return;
  form.reset();
  form.elements.id.value = servicio ? servicio.id : "";
  form.elements.categoria.value = servicio ? servicio.categoria || "Cortes" : "Cortes";
  form.elements.nombre.value = servicio ? servicio.nombre || "" : "";
  form.elements.descripcion.value = servicio ? servicio.descripcion || "" : "";
  form.elements.precio.value = servicio && servicio.precio != null ? servicio.precio : "";
  form.elements.duracion_min.value = servicio ? servicio.duracion_min || 30 : 30;
  form.elements.foto.value = servicio ? servicio.foto || "" : "";
  const titulo = document.querySelector("[data-servicio-titulo]");
  if (titulo) titulo.textContent = servicio ? "Editar servicio" : "Nuevo servicio";
  const borrar = document.querySelector("[data-servicio-eliminar]");
  if (borrar) borrar.hidden = !servicio;
  pintarPrevia();
  modal.hidden = false;
  form.elements.nombre.focus();
}

function pintarPrevia() {
  const caja = document.querySelector("[data-servicio-previa]");
  const form = document.querySelector("[data-servicio-form]");
  if (!caja || !form) return;
  const src = fotoSegura(form.elements.foto.value);
  caja.replaceChildren();
  if (!src) return;
  const img = document.createElement("img");
  img.src = src;
  img.alt = "";
  img.className = "servicio-mini";
  caja.appendChild(img);
}

async function cambiarActivo(servicio) {
  const anterior = servicio.activo !== false;
  servicio.activo = !anterior;
  pintarServicios();
  const { error } = await estado.db.from("servicios").update({ activo: servicio.activo }).eq("id", servicio.id);
  if (error) {
    servicio.activo = anterior;
    pintarServicios();
    fail("No se pudo actualizar el servicio.");
    return;
  }
  fail("");
}

async function eliminarServicio(servicio) {
  const ok = await preguntar("¿Eliminar " + servicio.nombre + "? Esta acción no se puede deshacer.", "Eliminar", "Cancelar");
  if (!ok) return;
  const { error } = await estado.db.from("servicios").delete().eq("id", servicio.id);
  if (error) {
    const detalle = String(error.code || "") + String(error.message || "");
    fail(/23503|foreign key/i.test(detalle) ? "Este servicio tiene reservas. Puedes desactivarlo para ocultarlo en la web." : "No se pudo eliminar el servicio.");
    return;
  }
  estado.servicios = estado.servicios.filter((item) => item.id !== servicio.id);
  const modal = document.querySelector("[data-servicio-modal]");
  if (modal) modal.hidden = true;
  fail("");
  pintarServicios();
  toast("Servicio eliminado.");
}

async function guardarServicio(evento) {
  evento.preventDefault();
  const form = evento.target;
  const errorModal = document.querySelector("[data-servicio-error]");
  const avisar = (mensaje) => {
    if (errorModal) {
      errorModal.hidden = !mensaje;
      errorModal.textContent = mensaje || "";
    }
  };
  const id = form.elements.id.value;
  const actual = id ? estado.servicios.find((item) => item.id === id) : null;
  const precioTexto = String(form.elements.precio.value || "").trim();
  const precio = precioTexto === "" ? null : Number(precioTexto);
  const fila = {
    categoria: String(form.elements.categoria.value || "Cortes").trim().slice(0, 40),
    nombre: String(form.elements.nombre.value || "").trim(),
    descripcion: String(form.elements.descripcion.value || "").trim().slice(0, 200) || null,
    precio,
    duracion_min: Number(form.elements.duracion_min.value),
    foto: String(form.elements.foto.value || "").trim() || null,
    orden: actual ? Number(actual.orden) || 0 : estado.servicios.reduce((max, item) => Math.max(max, Number(item.orden) || 0), 0) + 1,
    activo: actual ? actual.activo !== false : true
  };
  if (fila.nombre.length < 2) return avisar("Escribe el nombre del servicio.");
  if (!Number.isFinite(fila.duracion_min) || fila.duracion_min < 10 || fila.duracion_min > 240) return avisar("La duración debe estar entre 10 y 240 minutos.");
  if (precio != null && (!Number.isFinite(precio) || precio < 0)) return avisar("El precio no es válido.");
  if (fila.foto && !fotoSegura(fila.foto)) return avisar("La foto debe ser una dirección https.");
  const consulta = id
    ? estado.db.from("servicios").update(fila).eq("id", id).select()
    : estado.db.from("servicios").insert(fila).select();
  const { data, error } = await consulta;
  if (error) return avisar("No se pudo guardar el servicio.");
  if (id && actual) Object.assign(actual, fila);
  else if (data && data[0]) estado.servicios.push(data[0]);
  avisar("");
  document.querySelector("[data-servicio-modal]").hidden = true;
  pintarServicios();
  toast("Servicio guardado.");
}

function rangoResumen() {
  const hoy = hoyISO();
  if (estado.periodo === "hoy") return { desde: hoy, hasta: hoy };
  if (estado.periodo === "7") return { desde: sumarDias(hoy, -6), hasta: hoy };
  if (estado.periodo === "30") return { desde: sumarDias(hoy, -29), hasta: hoy };
  return {
    desde: (document.querySelector("[data-desde]") || {}).value || hoy,
    hasta: (document.querySelector("[data-hasta]") || {}).value || hoy
  };
}

async function cargarResumen() {
  const tarjetas = document.querySelector("[data-resumen-tarjetas]");
  const graficos = document.querySelector("[data-resumen-graficos]");
  if (!tarjetas || !graficos) return;
  tarjetas.replaceChildren(nodo("p", "mu", "Cargando…"));
  graficos.replaceChildren();
  const rango = rangoResumen();
  const { data, error } = await estado.db.rpc("panel_resumen", { p_desde: rango.desde, p_hasta: rango.hasta });
  if (error) {
    tarjetas.replaceChildren(nodo("p", "form-error", traducir(error)));
    return;
  }
  const resumen = filaRpc(data) || {};
  tarjetas.replaceChildren();
  [
    ["Reservas", resumen.reservas],
    ["Completadas", resumen.completadas],
    ["Canceladas", resumen.canceladas],
    ["No asistió", resumen.no_asistio],
    ["Ingresos", formatPrecio(resumen.ingresos || 0)],
    ["Visitas", resumen.visitas],
    ["Clics WhatsApp", resumen.clics_whatsapp]
  ].forEach(([etiqueta, valor]) => {
    const card = nodo("article");
    card.append(nodo("b", null, String(valor ?? 0)), document.createTextNode(etiqueta));
    tarjetas.appendChild(card);
  });
  graficos.append(
    grafico("Reservas por día", resumen.por_dia || [], "dia"),
    grafico("Reservas por hora", resumen.por_hora || [], "hora"),
    grafico("Reservas por servicio", resumen.por_servicio || [], "nombre"),
    grafico("Clics por servicio", resumen.interacciones_servicio || [], "nombre")
  );
}

function grafico(titulo, puntos, clave) {
  const caja = nodo("article", "grafico");
  caja.appendChild(nodo("h3", null, titulo));
  const lista = Array.isArray(puntos) ? puntos : [];
  if (!lista.length) {
    caja.appendChild(nodo("p", "mu", "Sin datos en este periodo."));
    return caja;
  }
  const maximo = Math.max(1, ...lista.map((item) => Number(item.cantidad) || 0));
  lista.forEach((punto) => {
    const cantidad = Number(punto.cantidad) || 0;
    let etiqueta = String(punto[clave] ?? "");
    if (clave === "hora") etiqueta = String(punto.hora).padStart(2, "0") + ":00";
    if (clave === "dia") etiqueta = fechaLegible(String(punto.dia).slice(0, 10)) || etiqueta;
    caja.appendChild(nodo("p", null, etiqueta + ": " + cantidad));
    const barra = nodo("div", "hbar");
    barra.style.width = Math.max(4, Math.round(cantidad / maximo * 100)) + "%";
    caja.appendChild(barra);
  });
  return caja;
}

function textoMinutos(valor, lista) {
  const numero = Number(valor);
  if (lista === ANTES || lista === CANCELAR) {
    if (!numero) return lista === CANCELAR ? "En cualquier momento" : "Sin mínimo";
    if (numero % 60 === 0) {
      const horas = numero / 60;
      const base = horas === 1 ? "1 hora" : horas + " horas";
      return lista === CANCELAR ? base + " antes" : base;
    }
    return numero + (lista === CANCELAR ? " minutos antes" : " minutos");
  }
  if (lista === DIAS_MAX) return numero + " días";
  return numero + " minutos";
}

function asegurarOpcion(select, valor, texto) {
  if (!select) return;
  const clave = String(valor);
  if (![...select.options].some((opcion) => opcion.value === clave)) {
    const opcion = document.createElement("option");
    opcion.value = clave;
    opcion.textContent = texto;
    select.appendChild(opcion);
  }
  select.value = clave;
}

function fijarSegmento(grupo, activo) {
  if (!grupo) return;
  grupo.querySelectorAll("[role='radio']").forEach((boton) => {
    const on = (boton.dataset.valor === "1") === Boolean(activo);
    boton.setAttribute("aria-checked", on ? "true" : "false");
  });
}

function leerAjustes() {
  const tomar = (nombre) => document.querySelector("[data-ajuste='" + nombre + "']");
  const interruptor = (nombre) => {
    const marcado = tomar(nombre).querySelector("[aria-checked='true']");
    return Boolean(marcado && marcado.dataset.valor === "1");
  };
  return {
    reservas_activas: interruptor("reservas_activas"),
    paso_min: Number(tomar("paso_min").value),
    anticipacion_min: Number(tomar("anticipacion_min").value),
    dias_max: Number(tomar("dias_max").value),
    cancelar_min: Number(tomar("cancelar_min").value),
    politica_version: tomar("politica_version").value.trim()
  };
}

function marcarAjustes() {
  const aviso = document.querySelector("[data-ajustes-aviso]");
  const guardar = document.querySelector("[data-ajustes-guardar]");
  let fila;
  try {
    fila = leerAjustes();
  } catch (error) {
    return;
  }
  const sucio = JSON.stringify(fila) !== estado.ajustesFoto;
  if (aviso) aviso.hidden = !sucio;
  if (guardar) guardar.disabled = !sucio;
  const estadoTexto = document.querySelector("[data-ajuste-estado]");
  if (estadoTexto) {
    estadoTexto.textContent = fila.reservas_activas
      ? "Las reservas en línea están activas."
      : "Las reservas en línea están pausadas.";
  }
}

function pintarAjustes() {
  const config = estado.config || {};
  fijarSegmento(document.querySelector("[data-ajuste='reservas_activas']"), config.reservas_activas !== false);
  const paso = document.querySelector("[data-ajuste='paso_min']");
  const antes = document.querySelector("[data-ajuste='anticipacion_min']");
  const dias = document.querySelector("[data-ajuste='dias_max']");
  const cancelar = document.querySelector("[data-ajuste='cancelar_min']");
  llenarSelect(paso, PASOS.map((n) => ({ valor: n, texto: textoMinutos(n, PASOS) })), config.paso_min ?? 30);
  llenarSelect(antes, ANTES.map((n) => ({ valor: n, texto: textoMinutos(n, ANTES) })), config.anticipacion_min ?? 60);
  llenarSelect(dias, DIAS_MAX.map((n) => ({ valor: n, texto: textoMinutos(n, DIAS_MAX) })), config.dias_max ?? 30);
  llenarSelect(cancelar, CANCELAR.map((n) => ({ valor: n, texto: textoMinutos(n, CANCELAR) })), config.cancelar_min ?? 120);
  asegurarOpcion(paso, config.paso_min ?? 30, textoMinutos(config.paso_min ?? 30, PASOS));
  asegurarOpcion(antes, config.anticipacion_min ?? 60, textoMinutos(config.anticipacion_min ?? 60, ANTES));
  asegurarOpcion(dias, config.dias_max ?? 30, textoMinutos(config.dias_max ?? 30, DIAS_MAX));
  asegurarOpcion(cancelar, config.cancelar_min ?? 120, textoMinutos(config.cancelar_min ?? 120, CANCELAR));
  const version = document.querySelector("[data-ajuste='politica_version']");
  if (version) version.value = config.politica_version || "1.0";
  estado.ajustesFoto = JSON.stringify(leerAjustes());
  marcarAjustes();
}

async function guardarAjustes() {
  const error = document.querySelector("[data-ajustes-error]");
  const ok = document.querySelector("[data-ajustes-ok]");
  if (error) error.hidden = true;
  if (ok) ok.hidden = true;
  const fila = leerAjustes();
  if (fila.paso_min < 10 || fila.paso_min > 120) return mostrarAjuste(error, "El intervalo debe estar entre 10 y 120 minutos.");
  if (fila.anticipacion_min < 0 || fila.anticipacion_min > 1440) return mostrarAjuste(error, "La anticipación debe estar entre 0 y 1440 minutos.");
  if (fila.dias_max < 1 || fila.dias_max > 90) return mostrarAjuste(error, "Los días adelante deben estar entre 1 y 90.");
  if (fila.cancelar_min < 0 || fila.cancelar_min > 2880) return mostrarAjuste(error, "El plazo para cancelar debe estar entre 0 y 2880 minutos.");
  if (!fila.politica_version) return mostrarAjuste(error, "Escribe la versión de la política.");
  const { error: fallo } = await estado.db.from("config").update(fila).eq("id", 1);
  if (fallo) return mostrarAjuste(error, traducir(fallo));
  Object.assign(estado.config, fila);
  estado.ajustesFoto = JSON.stringify(fila);
  marcarAjustes();
  if (ok) {
    ok.hidden = false;
    ok.textContent = "Cambios guardados";
  }
}

function mostrarAjuste(caja, mensaje) {
  if (!caja) return;
  caja.hidden = false;
  caja.textContent = mensaje;
}

async function refrescarNueva() {
  const form = document.querySelector("[data-nueva-form]");
  if (!form || !form.elements.fecha.value) return;
  const servicio = estado.servicios.find((item) => item.id === form.elements.servicio.value);
  const { data, error } = await estado.db.rpc("horas_disponibles", {
    p_fecha: form.elements.fecha.value,
    p_duracion: servicio ? servicio.duracion_min : 30
  });
  const horas = error ? [] : (Array.isArray(data) ? data : []);
  llenarSelect(form.elements.hora, horas.map((item) => ({ valor: String(item.slot).slice(0, 5), texto: horaLegible(item.slot) })));
  if (!horas.length) {
    const opcion = document.createElement("option");
    opcion.value = "";
    opcion.textContent = error ? traducir(error) : "Sin horarios este día";
    form.elements.hora.appendChild(opcion);
  }
}

function prepararNueva() {
  const form = document.querySelector("[data-nueva-form]");
  if (!form) return;
  const servicios = estado.servicios.filter((item) => item.activo !== false);
  llenarSelect(form.elements.servicio, servicios.map((item) => ({ valor: item.id, texto: item.nombre })));
  if (!form.elements.fecha.value) form.elements.fecha.value = estado.agendaFecha || hoyISO();
  refrescarNueva();
}

async function crearCita(evento) {
  evento.preventDefault();
  const form = evento.target;
  const error = document.querySelector("[data-nueva-error]");
  error.hidden = true;
  const nombre = nombreValido(form.elements.nombre.value);
  const cel = celularValido(form.elements.celular.value);
  if (!nombre) return nuevaError(error, "Escribe el nombre.");
  if (!cel.ok) return nuevaError(error, "Revisa el celular: 10 dígitos y empieza por 3.");
  if (!form.elements.hora.value) return nuevaError(error, "Elige una hora disponible.");
  if (!form.elements.autoriza.checked) return nuevaError(error, "Marca la autorización del cliente.");
  const respuesta = await estado.db.rpc("crear_reserva", {
    p_servicio: form.elements.servicio.value,
    p_fecha: form.elements.fecha.value,
    p_hora: form.elements.hora.value,
    p_nombre: nombre,
    p_telefono: cel.digitos,
    p_notas: String(form.elements.notas.value || "").slice(0, 200),
    p_autoriza: true
  });
  if (respuesta.error) return nuevaError(error, traducir(respuesta.error));
  const fila = filaRpc(respuesta.data);
  if (fila && fila.token) {
    const marca = await estado.db.from("reservas").update({ origen: "panel" }).eq("token", fila.token);
    if (marca.error) toast("La cita se creó, pero no quedó marcada como hecha en el panel.", false);
  }
  document.querySelector("[data-nueva-modal]").hidden = true;
  form.reset();
  await cargarReservas(false);
  toast("Cita creada.");
}

function nuevaError(caja, mensaje) {
  caja.hidden = false;
  caja.textContent = mensaje;
}

function enlazar() {
  document.querySelector("[data-salir]").addEventListener("click", salir);
  document.querySelector("[data-agenda-fecha]").addEventListener("change", (evento) => {
    estado.agendaFecha = evento.target.value;
    pintarAgenda();
  });
  document.querySelectorAll("[data-agenda-modo]").forEach((boton) => {
    boton.addEventListener("click", () => {
      estado.agendaModo = boton.dataset.agendaModo;
      document.querySelectorAll("[data-agenda-modo]").forEach((item) => {
        item.setAttribute("aria-pressed", item === boton ? "true" : "false");
      });
      pintarAgenda();
    });
  });
  document.querySelector("[data-imprimir]").addEventListener("click", () => {
    estado.agendaModo = "dia";
    document.querySelectorAll("[data-agenda-modo]").forEach((item) => {
      item.setAttribute("aria-pressed", item.dataset.agendaModo === "dia" ? "true" : "false");
    });
    pintarAgenda();
    window.print();
  });
  document.querySelector("[data-nueva]").addEventListener("click", () => {
    prepararNueva();
    document.querySelector("[data-nueva-modal]").hidden = false;
  });
  document.querySelector("[data-nueva-cerrar]").addEventListener("click", () => {
    document.querySelector("[data-nueva-modal]").hidden = true;
  });
  document.querySelector("[data-cita-cerrar]").addEventListener("click", () => {
    document.querySelector("[data-cita-modal]").hidden = true;
  });
  const nueva = document.querySelector("[data-nueva-form]");
  nueva.elements.servicio.addEventListener("change", refrescarNueva);
  nueva.elements.fecha.addEventListener("change", refrescarNueva);
  nueva.addEventListener("submit", crearCita);
  ["[data-buscar]", "[data-filtro-desde]", "[data-filtro-hasta]", "[data-filtro-estado]", "[data-filtro-servicio]"].forEach((selector) => {
    const el = document.querySelector(selector);
    if (!el) return;
    el.addEventListener("input", pintarReservas);
    el.addEventListener("change", pintarReservas);
  });
  document.querySelector("[data-csv]").addEventListener("click", exportarCsv);
  document.querySelector("[data-horario-guardar]").addEventListener("click", guardarHorario);
  document.querySelector("[data-cap-menos]").addEventListener("click", () => guardarCapacidad(-1));
  document.querySelector("[data-cap-mas]").addEventListener("click", () => guardarCapacidad(1));
  document.querySelectorAll("[data-servicio-nuevo]").forEach((boton) => boton.addEventListener("click", () => abrirServicio(null)));
  document.querySelector("[data-servicio-cancelar]").addEventListener("click", () => {
    document.querySelector("[data-servicio-modal]").hidden = true;
  });
  const formServicio = document.querySelector("[data-servicio-form]");
  formServicio.addEventListener("submit", guardarServicio);
  formServicio.elements.foto.addEventListener("input", pintarPrevia);
  document.querySelector("[data-servicio-eliminar]").addEventListener("click", () => {
    const id = formServicio.elements.id.value;
    const servicio = estado.servicios.find((item) => item.id === id);
    if (servicio) eliminarServicio(servicio);
  });
  document.querySelectorAll("[data-periodo]").forEach((boton) => {
    boton.addEventListener("click", () => {
      estado.periodo = boton.dataset.periodo;
      document.querySelectorAll("[data-periodo]").forEach((item) => item.setAttribute("aria-pressed", item === boton ? "true" : "false"));
      document.querySelector("[data-rango]").hidden = estado.periodo !== "rango";
      cargarResumen();
    });
  });
  document.querySelector("[data-desde]").addEventListener("change", cargarResumen);
  document.querySelector("[data-hasta]").addEventListener("change", cargarResumen);
  const ajustes = document.querySelector("[data-ajustes]");
  ajustes.addEventListener("submit", (evento) => evento.preventDefault());
  ajustes.addEventListener("change", marcarAjustes);
  ajustes.addEventListener("input", marcarAjustes);
  document.querySelectorAll("[data-ajuste][role='radiogroup']").forEach((grupo) => {
    grupo.addEventListener("click", (evento) => {
      const boton = evento.target.closest("[role='radio']");
      if (!boton) return;
      fijarSegmento(grupo, boton.dataset.valor === "1");
      marcarAjustes();
    });
  });
  document.querySelector("[data-ajustes-guardar]").addEventListener("click", guardarAjustes);
  document.querySelector("[data-ajustes-descartar]").addEventListener("click", pintarAjustes);
  const llegada = document.querySelector("[data-llegada]");
  if (llegada) llegada.addEventListener("click", () => abrir("reservas"));
  window.addEventListener("beforeunload", (evento) => {
    if (document.querySelector("[data-ajustes-aviso]:not([hidden])")) {
      evento.preventDefault();
      evento.returnValue = "";
    }
  });
  ["pointerdown", "keydown"].forEach((tipo) => {
    window.addEventListener(tipo, () => { estado.marca = Date.now(); }, { passive: true });
  });
  window.setInterval(() => {
    if (Date.now() - estado.marca >= 15 * 60 * 1000) salir();
  }, 20000);
  window.setInterval(() => {
    if (document.visibilityState === "visible") cargarReservas(true);
  }, 30000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") cargarReservas(true);
  });
  document.addEventListener("keydown", (evento) => {
    if (evento.key !== "Escape") return;
    document.querySelectorAll(".modal").forEach((modal) => {
      if (modal.hidden) return;
      if (modal.hasAttribute("data-confirmar")) {
        const no = modal.querySelector("[data-confirmar-no]");
        if (no) no.click();
        return;
      }
      modal.hidden = true;
    });
  });
}

async function salir() {
  try {
    await estado.db.auth.signOut();
  } catch (error) {}
  window.location.replace("admin-login.html");
}

async function boot() {
  const db = clienteAdmin();
  if (!db) {
    window.location.replace("admin-login.html");
    return;
  }
  estado.db = db;
  const sesion = await db.auth.getSession();
  if (!sesion.data || !sesion.data.session) {
    window.location.replace("admin-login.html");
    return;
  }
  const user = sesion.data.session.user;
  const admins = await db.from("admins").select("id, nombre").eq("id", user.id).maybeSingle();
  if (admins.error || !(Array.isArray(admins.data) ? admins.data[0] : admins.data)) {
    await db.auth.signOut();
    window.location.replace("admin-login.html?error=permisos");
    return;
  }
  const fila = Array.isArray(admins.data) ? admins.data[0] : admins.data;
  const nombre = document.querySelector("[data-nombre]");
  if (nombre) nombre.textContent = fila.nombre || user.email || "Barbero";
  try {
    await cargarBase();
    await cargarReservas(false);
  } catch (error) {
    fail(traducir(error));
  }
  const app = document.querySelector("[data-app]");
  const carga = document.querySelector("[data-cargando]");
  if (carga) carga.hidden = true;
  if (app) app.hidden = false;
  montarNav();
  enlazar();
}

boot();

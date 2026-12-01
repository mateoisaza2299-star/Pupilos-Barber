import { negocio, formatPrecio, formatDuracion } from "./config.js";
import { clientePublico, registrarEvento, filaRpc } from "./supabase.js";
import { traducir, celularValido, nombreValido } from "./errores.js";
import { hoyISO, sumarDias, fechaLegible, fechaCorta, horaLegible, aMinutos, instanteBogota } from "./tiempo.js";
import { nodo } from "./dom.js";

const LLAVE = "pupilos_citas";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ESTADOS = {
  pendiente: "Pendiente de confirmación",
  confirmada: "Confirmada",
  completada: "Completada",
  cancelada: "Cancelada",
  no_asistio: "No asististe"
};

const estado = {
  config: null,
  servicios: [],
  horario: [],
  paso: 0,
  servicioId: "",
  fecha: "",
  hora: "",
  ofertas: new Map(),
  fechas: 7,
  modo: "",
  token: "",
  citas: new Map(),
  db: null,
  cargaHoras: 0,
  autoriza: false
};

function leerTokens() {
  try {
    const lista = JSON.parse(localStorage.getItem(LLAVE) || "[]");
    if (!Array.isArray(lista)) return [];
    const unicos = [];
    lista.forEach((item) => {
      const token = String(item || "").trim().toLowerCase();
      if (!UUID.test(token) || unicos.includes(token)) return;
      unicos.push(token);
    });
    return unicos.slice(0, 5);
  } catch (error) {
    return [];
  }
}

function guardarToken(token) {
  const limpio = String(token || "").trim().toLowerCase();
  if (!UUID.test(limpio)) return;
  const lista = [limpio, ...leerTokens().filter((item) => item !== limpio)].slice(0, 5);
  try {
    localStorage.setItem(LLAVE, JSON.stringify(lista));
  } catch (error) {}
}

function olvidarToken(token) {
  try {
    localStorage.setItem(LLAVE, JSON.stringify(leerTokens().filter((item) => item !== token)));
  } catch (error) {}
}

function serviciosActivos() {
  return estado.servicios
    .filter((item) => item.activo !== false)
    .sort((a, b) => (Number(a.orden) || 0) - (Number(b.orden) || 0) || String(a.nombre).localeCompare(String(b.nombre), "es"));
}

function servicioActual() {
  return estado.servicios.find((item) => item.id === estado.servicioId) || null;
}

function duracionElegida() {
  if (estado.modo === "reagendar") {
    const cita = estado.citas.get(estado.token) || {};
    return Number(cita.duracion_min) || 30;
  }
  return Number((servicioActual() || {}).duracion_min) || 30;
}

function agendaAbierta() {
  return Boolean(estado.config && estado.config.reservas_activas !== false && serviciosActivos().length);
}

function precioDe(servicio) {
  return formatPrecio(servicio && servicio.precio);
}

function setError(texto) {
  const caja = document.querySelector("[data-reserva-error]");
  if (!caja) return;
  caja.textContent = texto || "";
}

function pasos() {
  return estado.modo === "reagendar" ? ["horario"] : ["servicio", "horario", "datos"];
}

async function cargarHoras(fecha) {
  const { data, error } = await estado.db.rpc("horas_disponibles", {
    p_fecha: fecha,
    p_duracion: duracionElegida()
  });
  if (error) throw error;
  const mapa = new Map();
  (Array.isArray(data) ? data : []).forEach((fila) => {
    const slot = String(fila.slot || fila || "").slice(0, 5);
    if (/^\d{2}:\d{2}$/.test(slot)) mapa.set(slot, true);
  });
  return mapa;
}

function pintarMenu() {
  const menu = document.getElementById("menu");
  if (!menu) return;
  menu.replaceChildren();
  const lista = serviciosActivos();
  if (!lista.length) {
    menu.appendChild(nodo("p", "mu", estado.db ? "No hay servicios publicados por ahora." : "No pudimos cargar los servicios."));
    return;
  }
  lista.forEach((servicio) => {
    const det = document.createElement("details");
    det.name = "srv";
    const sum = document.createElement("summary");
    sum.textContent = servicio.nombre;
    const cuerpo = document.createElement("div");
    if (servicio.descripcion) cuerpo.appendChild(nodo("p", null, servicio.descripcion));
    const meta = [formatDuracion(servicio.duracion_min), precioDe(servicio) || "Precio por confirmar"].filter(Boolean).join(" · ");
    cuerpo.appendChild(nodo("p", null, meta));
    if (servicio.categoria) cuerpo.appendChild(nodo("p", null, servicio.categoria));
    const fila = nodo("div", "row");
    const ficha = nodo("a", "btn o", "Ver ficha");
    ficha.href = "servicio.html?id=" + encodeURIComponent(servicio.id);
    const reservar = nodo("button", "btn", "Reservar");
    reservar.type = "button";
    reservar.addEventListener("click", () => {
      estado.modo = "";
      estado.servicioId = servicio.id;
      estado.paso = 1;
      estado.hora = "";
      pintarPaso();
      const destino = document.getElementById("reserva");
      if (destino) destino.scrollIntoView({ behavior: "smooth" });
    });
    fila.append(ficha, reservar);
    cuerpo.appendChild(fila);
    det.append(sum, cuerpo);
    menu.appendChild(det);
  });
}

function pintarHorarioPublico() {
  const caja = document.querySelector("[data-horario-publico]");
  if (!caja) return;
  const nombres = ["", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
  const abiertos = (estado.horario || []).filter((dia) => dia.activo && dia.abre && dia.cierra);
  if (!abiertos.length) {
    caja.textContent = "Horario: por confirmar";
    return;
  }
  const grupos = new Map();
  (estado.horario || []).forEach((dia) => {
    const clave = dia.activo ? String(dia.abre).slice(0, 5) + "-" + String(dia.cierra).slice(0, 5) : "cerrado";
    if (!grupos.has(clave)) grupos.set(clave, []);
    grupos.get(clave).push(nombres[dia.dia] || "");
  });
  const partes = [];
  grupos.forEach((dias, clave) => {
    const etiqueta = dias.filter(Boolean).join(", ");
    partes.push(clave === "cerrado" ? etiqueta + " cerrado" : etiqueta + " " + horaLegible(clave.slice(0, 5)) + " a " + horaLegible(clave.slice(6, 11)));
  });
  caja.textContent = "Horario: " + partes.join(". ");
}

function pintarPaso() {
  const titulo = document.querySelector("[data-paso]");
  const barra = document.querySelector("[data-prog]");
  const cuerpo = document.querySelector("[data-paso-cuerpo]");
  if (!cuerpo) return;
  setError("");
  if (!estado.db) {
    if (titulo) titulo.textContent = "Reservas";
    cuerpo.replaceChildren(nodo("p", null, "La agenda en línea no está disponible por ahora."));
    return;
  }
  if (!agendaAbierta() && estado.modo !== "reagendar") {
    if (titulo) titulo.textContent = "Reservas";
    cuerpo.replaceChildren(nodo("p", null, "La agenda en línea está pausada. Puedes visitarnos en el local."));
    return;
  }
  const claves = pasos();
  const clave = claves[Math.min(estado.paso, claves.length - 1)];
  const nombres = { servicio: "Servicio", horario: "Día y hora", datos: "Tus datos" };
  if (titulo) titulo.textContent = (estado.modo === "reagendar" ? "Cambiar cita · " : "Paso " + (claves.indexOf(clave) + 1) + " de " + claves.length + ": ") + nombres[clave];
  if (barra) barra.style.width = ((claves.indexOf(clave) + 1) * 100 / claves.length) + "%";
  cuerpo.replaceChildren();
  if (clave === "servicio") pintarServicios(cuerpo);
  if (clave === "horario") pintarHorario(cuerpo);
  if (clave === "datos") pintarDatos(cuerpo);
}

function pintarServicios(host) {
  serviciosActivos().forEach((servicio) => {
    const boton = nodo("button", "opt", "");
    boton.type = "button";
    boton.setAttribute("aria-pressed", servicio.id === estado.servicioId ? "true" : "false");
    const fuerte = nodo("strong", null, servicio.nombre);
    const meta = nodo("span", "mu", " · " + [formatDuracion(servicio.duracion_min), precioDe(servicio)].filter(Boolean).join(" · "));
    boton.append(fuerte, meta);
    boton.addEventListener("click", () => {
      estado.servicioId = servicio.id;
      estado.hora = "";
      estado.paso = 1;
      if (!estado._inicio) {
        estado._inicio = true;
        registrarEvento("reserva_iniciada");
      }
      pintarPaso();
    });
    host.appendChild(boton);
  });
}

function pintarHorario(host) {
  const servicio = servicioActual();
  if (servicio && estado.modo !== "reagendar") {
    host.appendChild(nodo("p", null, [servicio.nombre, formatDuracion(servicio.duracion_min), precioDe(servicio)].filter(Boolean).join(" · ")));
    const cambiar = nodo("button", "btn o sm", "Cambiar servicio");
    cambiar.type = "button";
    cambiar.addEventListener("click", () => {
      estado.paso = 0;
      estado.hora = "";
      pintarPaso();
    });
    host.appendChild(cambiar);
  }
  host.appendChild(nodo("p", "mu", "Duración: " + (formatDuracion(duracionElegida()) || "30 min")));
  const maximo = Math.max(1, Number(estado.config && estado.config.dias_max) || 30);
  const hoy = hoyISO();
  if (!estado.fecha) estado.fecha = hoy;
  const tira = nodo("div", "dias-tira");
  tira.setAttribute("role", "listbox");
  tira.setAttribute("aria-label", "Fechas");
  const visibles = Math.min(estado.fechas, maximo);
  for (let i = 0; i < visibles; i += 1) {
    const fecha = sumarDias(hoy, i);
    const boton = nodo("button", "dia-btn" + (fecha === estado.fecha ? " is-on" : ""), "");
    boton.type = "button";
    boton.setAttribute("aria-pressed", fecha === estado.fecha ? "true" : "false");
    boton.append(nodo("span", "dia-nombre", fecha === hoy ? "Hoy" : fechaCorta(fecha).split(" ")[0]), nodo("span", null, String(Number(fecha.slice(8)))));
    boton.addEventListener("click", () => {
      estado.fecha = fecha;
      estado.hora = "";
      pintarPaso();
    });
    tira.appendChild(boton);
  }
  host.appendChild(tira);
  if (visibles < maximo) {
    const mas = nodo("button", "btn o sm", "Ver más fechas");
    mas.type = "button";
    mas.addEventListener("click", () => {
      estado.fechas = Math.min(maximo, estado.fechas + 7);
      pintarPaso();
    });
    host.appendChild(mas);
  }
  const horas = nodo("div", null);
  horas.appendChild(nodo("p", "mu", "Buscando horas…"));
  host.appendChild(horas);
  const marca = ++estado.cargaHoras;
  cargarHoras(estado.fecha).then((mapa) => {
    if (marca !== estado.cargaHoras) return;
    estado.ofertas = mapa;
    pintarHoras(horas, mapa);
  }).catch((error) => {
    if (marca !== estado.cargaHoras) return;
    horas.replaceChildren(nodo("p", "form-error", traducir(error)));
  });
}

function pintarHoras(host, mapa) {
  host.replaceChildren();
  const slots = [...mapa.keys()].sort();
  if (!slots.length) {
    const vacio = nodo("div");
    vacio.appendChild(nodo("p", null, "Sin horarios disponibles este día."));
    host.appendChild(vacio);
    return;
  }
  const grupos = [
    ["Mañana", (slot) => aMinutos(slot) < 12 * 60],
    ["Tarde", (slot) => aMinutos(slot) >= 12 * 60 && aMinutos(slot) < 18 * 60],
    ["Noche", (slot) => aMinutos(slot) >= 18 * 60]
  ];
  grupos.forEach(([titulo, filtro]) => {
    const delGrupo = slots.filter(filtro);
    if (!delGrupo.length) return;
    const bloque = nodo("div", "hora-grupo");
    bloque.appendChild(nodo("p", "hora-titulo", titulo));
    const fila = nodo("div", "hora-fila");
    delGrupo.forEach((slot) => {
      const boton = nodo("button", "hora-btn" + (slot === estado.hora ? " is-on" : ""), horaLegible(slot));
      boton.type = "button";
      boton.addEventListener("click", () => elegirHora(slot));
      fila.appendChild(boton);
    });
    bloque.appendChild(fila);
    host.appendChild(bloque);
  });
  if (estado.modo === "reagendar" && estado.hora) {
    const guardar = nodo("button", "btn", "Guardar nueva hora");
    guardar.type = "button";
    guardar.addEventListener("click", () => guardarReagendo(guardar));
    host.appendChild(guardar);
  }
}

function elegirHora(slot) {
  estado.hora = slot;
  if (estado.modo === "reagendar") {
    pintarPaso();
    return;
  }
  estado.paso = 2;
  pintarPaso();
}

async function guardarReagendo(boton) {
  boton.disabled = true;
  try {
    const { error } = await estado.db.rpc("reagendar_reserva", {
      p_token: estado.token,
      p_fecha: estado.fecha,
      p_hora: estado.hora
    });
    if (error) throw error;
    estado.modo = "";
    estado.paso = 0;
    await refrescarCitas();
    pintarPaso();
    const cita = document.getElementById("cita");
    if (cita) cita.scrollIntoView({ behavior: "smooth" });
  } catch (error) {
    setError(traducir(error));
    boton.disabled = false;
  }
}

function pintarDatos(host) {
  const form = nodo("form");
  form.noValidate = true;
  const trampaCaja = nodo("div", "trampa");
  const trampa = document.createElement("input");
  trampa.type = "text";
  trampa.name = "website";
  trampa.tabIndex = -1;
  trampa.autocomplete = "off";
  trampa.setAttribute("aria-hidden", "true");
  trampaCaja.appendChild(trampa);
  const nombre = document.createElement("input");
  nombre.name = "nombre";
  nombre.autocomplete = "name";
  nombre.maxLength = 80;
  nombre.required = true;
  const labNom = nodo("label", "campo");
  labNom.append(nodo("span", null, "Nombre"), nombre);
  const cel = document.createElement("input");
  cel.name = "celular";
  cel.type = "tel";
  cel.inputMode = "numeric";
  cel.autocomplete = "tel";
  cel.maxLength = 13;
  cel.placeholder = "3001234567";
  cel.required = true;
  const labCel = nodo("label", "campo");
  labCel.append(nodo("span", null, "Celular"), cel);
  const notas = document.createElement("textarea");
  notas.name = "notas";
  notas.maxLength = 200;
  notas.rows = 3;
  const labNotas = nodo("label", "campo");
  labNotas.append(nodo("span", null, "Notas (opcional)"), notas);
  const check = document.createElement("input");
  check.type = "checkbox";
  check.name = "autoriza";
  check.checked = estado.autoriza === true;
  const labCheck = nodo("label", "campo");
  const politica = nodo("a", null, "política de tratamiento de datos");
  politica.href = "politica-de-datos.html";
  const texto = document.createElement("span");
  texto.append("Autorizo el tratamiento de mis datos según la ", politica, ".");
  labCheck.append(check, texto);
  const menor = nodo("p", "ayuda", "Si reservas para un menor, declaras ser su padre, madre o representante.");
  const enviar = nodo("button", "btn", "Confirmar reserva");
  enviar.type = "submit";
  const atras = nodo("button", "btn o", "Atrás");
  atras.type = "button";
  atras.addEventListener("click", () => {
    estado.paso = 1;
    pintarPaso();
  });
  const fila = nodo("div", "row");
  fila.append(atras, enviar);
  form.append(trampaCaja, resumen(), labNom, labCel, labNotas, labCheck, menor, fila);
  form.addEventListener("submit", (evento) => enviarReserva(evento, form, enviar));
  host.appendChild(form);
}

function resumen() {
  const servicio = servicioActual();
  const caja = nodo("p", null, [servicio && servicio.nombre, fechaLegible(estado.fecha), horaLegible(estado.hora), precioDe(servicio)].filter(Boolean).join(" · "));
  return caja;
}

async function enviarReserva(evento, form, boton) {
  evento.preventDefault();
  const datos = new FormData(form);
  if (String(datos.get("website") || "").trim()) {
    form.replaceChildren(nodo("p", null, "Recibimos tu solicitud."));
    return;
  }
  const nombre = nombreValido(datos.get("nombre"));
  const cel = celularValido(datos.get("celular"));
  if (!nombre) return setError("Escribe tu nombre.");
  if (!cel.ok) return setError("El celular debe tener 10 dígitos y empezar por 3.");
  if (!form.elements.autoriza.checked) return setError("Debes aceptar el tratamiento de datos para reservar.");
  if (!estado.hora || !estado.ofertas.has(estado.hora)) return setError("Esa hora acaba de ocuparse. Elige otra.");
  estado.autoriza = true;
  boton.disabled = true;
  boton.textContent = "Reservando…";
  try {
    const respuesta = await estado.db.rpc("crear_reserva", {
      p_servicio: estado.servicioId,
      p_fecha: estado.fecha,
      p_hora: estado.hora,
      p_nombre: nombre,
      p_telefono: cel.digitos,
      p_notas: String(datos.get("notas") || "").slice(0, 200),
      p_autoriza: true
    });
    if (respuesta.error) throw respuesta.error;
    const fila = filaRpc(respuesta.data);
    if (!fila || !fila.token) throw new Error("sin token");
    guardarToken(fila.token);
    await refrescarCitas();
    const cuerpo = document.querySelector("[data-paso-cuerpo]");
    const titulo = document.querySelector("[data-paso]");
    if (titulo) titulo.textContent = "Listo";
    const barra = document.querySelector("[data-prog]");
    if (barra) barra.style.width = "100%";
    const cita = estado.citas.get(String(fila.token).toLowerCase());
    if (cuerpo) {
      cuerpo.replaceChildren(
        nodo("p", null, "Cita " + (fila.numero || (cita && cita.numero) || "")),
        nodo("p", null, [cita && cita.servicio, fechaLegible(estado.fecha), horaLegible(estado.hora), negocio.direccion].filter(Boolean).join(" · ")),
        nodo("p", "ayuda", "También puedes verla en Mi cita. Guarda esta página en el mismo celular para consultarla después.")
      );
      const otra = nodo("button", "btn o", "Reservar otra");
      otra.type = "button";
      otra.addEventListener("click", () => {
        estado.paso = 0;
        estado.hora = "";
        estado.servicioId = "";
        pintarPaso();
      });
      cuerpo.appendChild(otra);
    }
    const ancla = document.getElementById("cita");
    if (ancla) ancla.scrollIntoView({ behavior: "smooth" });
  } catch (error) {
    setError(traducir(error));
    boton.disabled = false;
    boton.textContent = "Confirmar reserva";
  }
}

async function refrescarCitas() {
  const tokens = leerTokens();
  await Promise.all(tokens.map(async (token) => {
    const { data, error } = await estado.db.rpc("estado_reserva", { p_token: token });
    if (error || data == null) {
      estado.citas.delete(token);
      return;
    }
    const fila = filaRpc(data);
    if (fila) estado.citas.set(token, { ...fila, token });
  }));
  pintarCita();
}

function citaVisible() {
  const tokens = leerTokens();
  for (const token of tokens) {
    const cita = estado.citas.get(token);
    if (cita && (cita.estado === "pendiente" || cita.estado === "confirmada")) return { token, cita };
  }
  for (const token of tokens) {
    const cita = estado.citas.get(token);
    if (cita) return { token, cita };
  }
  return null;
}

function pintarCita() {
  const host = document.querySelector("[data-cita]");
  if (!host) return;
  host.replaceChildren();
  const actual = citaVisible();
  if (!actual) {
    host.appendChild(nodo("p", "mu", "Cuando reserves, el estado de tu cita aparece aquí, en este navegador."));
    return;
  }
  const { token, cita } = actual;
  const tarjeta = nodo("article", "cita-card");
  tarjeta.append(
    nodo("p", "cita-estado", ESTADOS[cita.estado] || cita.estado),
    nodo("p", null, "Cita " + (cita.numero || "")),
    nodo("p", null, [cita.servicio, fechaLegible(cita.fecha), horaLegible(cita.hora), cita.direccion || negocio.direccion].filter(Boolean).join(" · "))
  );
  if (cita.precio != null && cita.precio !== "") tarjeta.appendChild(nodo("p", null, formatPrecio(cita.precio)));
  const acciones = nodo("div", "row");
  const terminal = ["completada", "cancelada", "no_asistio"].includes(cita.estado);
  if (!terminal && cita.puede_cancelar) {
    const cancelar = nodo("button", "btn o", "Cancelar cita");
    cancelar.type = "button";
    cancelar.addEventListener("click", () => cancelarCita(token, cancelar));
    const cambiar = nodo("button", "btn o", "Cambiar fecha u hora");
    cambiar.type = "button";
    cambiar.addEventListener("click", () => {
      estado.modo = "reagendar";
      estado.token = token;
      estado.paso = 0;
      estado.fecha = cita.fecha;
      estado.hora = "";
      pintarPaso();
      const destino = document.getElementById("reserva");
      if (destino) destino.scrollIntoView({ behavior: "smooth" });
    });
    acciones.append(cancelar, cambiar);
  } else if (!terminal) {
    tarjeta.appendChild(nodo("p", "ayuda", "Ya no se puede cancelar en línea. Llama al local si necesitas un cambio."));
  }
  if (terminal) {
    const descartar = nodo("button", "btn o", "Quitar de este celular");
    descartar.type = "button";
    descartar.addEventListener("click", () => {
      olvidarToken(token);
      estado.citas.delete(token);
      pintarCita();
    });
    acciones.appendChild(descartar);
  }
  const cal = nodo("button", "btn bl", "Agregar al calendario");
  cal.type = "button";
  cal.addEventListener("click", () => descargarIcs(cita));
  const llegar = nodo("a", "btn o", "Cómo llegar");
  llegar.href = negocio.maps;
  llegar.target = "_blank";
  llegar.rel = "noopener";
  llegar.dataset.mapa = "1";
  acciones.append(cal, llegar);
  tarjeta.appendChild(acciones);
  const nota = nodo("p", "form-error");
  nota.dataset.citaNota = "1";
  tarjeta.appendChild(nota);
  host.appendChild(tarjeta);
}

async function cancelarCita(token, boton) {
  const ok = window.confirm("¿Cancelar esta cita?");
  if (!ok) return;
  boton.disabled = true;
  try {
    const { error } = await estado.db.rpc("cancelar_reserva", { p_token: token });
    if (error) throw error;
    await refrescarCitas();
  } catch (error) {
    const nota = document.querySelector("[data-cita-nota]");
    if (nota) nota.textContent = traducir(error);
    boton.disabled = false;
  }
}

function descargarIcs(fila) {
  const inicio = instanteBogota(fila.fecha, fila.hora);
  const fin = inicio + (Number(fila.duracion_min) || 30) * 60000;
  const marca = (ms) => {
    const fecha = new Date(ms - 5 * 3600000);
    const y = fecha.getUTCFullYear();
    const m = String(fecha.getUTCMonth() + 1).padStart(2, "0");
    const d = String(fecha.getUTCDate()).padStart(2, "0");
    const h = String(fecha.getUTCHours()).padStart(2, "0");
    const min = String(fecha.getUTCMinutes()).padStart(2, "0");
    return y + m + d + "T" + h + min + "00";
  };
  const limpio = (valor) => String(valor || "").replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
  const lineas = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Pupilos Barber//Citas//ES",
    "BEGIN:VEVENT",
    "UID:" + (fila.numero || "cita") + "@pupilos",
    "DTSTART;TZID=America/Bogota:" + marca(inicio),
    "DTEND;TZID=America/Bogota:" + marca(fin),
    "SUMMARY:" + limpio((fila.servicio || "Cita") + " en " + negocio.nombre),
    "LOCATION:" + limpio(fila.direccion || negocio.direccion),
    "END:VEVENT",
    "END:VCALENDAR"
  ];
  const blob = new Blob([lineas.join("\r\n")], { type: "text/calendar" });
  const url = URL.createObjectURL(blob);
  const enlace = nodo("a");
  enlace.href = url;
  enlace.download = "cita-pupilos.ics";
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function precargar() {
  const params = new URLSearchParams(window.location.search);
  const servicio = params.get("servicio");
  const token = params.get("token");
  if (token && UUID.test(token)) guardarToken(token);
  if (servicio && serviciosActivos().some((item) => item.id === servicio)) {
    estado.servicioId = servicio;
    estado.paso = 1;
    if (!estado._inicio) {
      estado._inicio = true;
      registrarEvento("reserva_iniciada");
    }
  }
}

function fraseCancelacion() {
  const caja = document.querySelector("[data-plazo]");
  if (!caja || !estado.config) return;
  const minutos = Number(estado.config.cancelar_min);
  if (!minutos) caja.textContent = "Puedes cancelar en línea hasta la hora de la cita.";
  else if (minutos % 60 === 0) caja.textContent = "Puedes cancelar en línea hasta " + (minutos / 60) + " h antes.";
  else caja.textContent = "Puedes cancelar en línea hasta " + minutos + " min antes.";
}

async function iniciar() {
  if (!document.querySelector("[data-reserva]")) return;
  estado.db = clientePublico();
  if (!estado.db) {
    pintarMenu();
    pintarPaso();
    return;
  }
  const [config, servicios, horario] = await Promise.all([
    estado.db.from("config").select("*").eq("id", 1).limit(1),
    estado.db.from("servicios").select("*").order("orden"),
    estado.db.from("horario_local").select("*").order("dia")
  ]);
  if (config.error || servicios.error || horario.error) {
    estado.db = null;
    pintarMenu();
    pintarPaso();
    const mia = document.querySelector("[data-cita]");
    if (mia) mia.replaceChildren(nodo("p", "mu", traducir(config.error || servicios.error || horario.error)));
    return;
  }
  estado.config = (config.data && config.data[0]) || null;
  estado.servicios = servicios.data || [];
  estado.horario = horario.data || [];
  pintarMenu();
  pintarHorarioPublico();
  fraseCancelacion();
  precargar();
  pintarPaso();
  try {
    await refrescarCitas();
  } catch (error) {
    const mia = document.querySelector("[data-cita]");
    if (mia && !mia.childNodes.length) mia.appendChild(nodo("p", "mu", traducir(error)));
  }
}

iniciar();

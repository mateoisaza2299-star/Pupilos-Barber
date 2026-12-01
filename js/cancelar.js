import { negocio, formatPrecio, formatDuracion } from "./config.js";
import { clientePublico, filaRpc } from "./supabase.js";
import { traducir } from "./errores.js";
import { fechaCita, horaLegible, hoyISO, sumarDias } from "./tiempo.js";
import { nodo } from "./dom.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ESTADOS = {
  pendiente: "Pendiente de confirmación",
  confirmada: "Confirmada",
  completada: "Completada",
  cancelada: "Cancelada",
  no_asistio: "No asististe"
};

function aviso(texto) {
  const caja = document.querySelector("[data-cancelar-estado]");
  if (!caja) return;
  caja.hidden = !texto;
  caja.textContent = texto || "";
}

function tokenDe() {
  const token = new URLSearchParams(window.location.search).get("token") || "";
  return UUID.test(token) ? token : "";
}

async function confirmar(token) {
  const si = document.querySelector("[data-cancelar-si]");
  if (si) si.disabled = true;
  const db = clientePublico();
  try {
    const { error } = await db.rpc("cancelar_reserva", { p_token: token });
    if (error) throw error;
    const titulo = document.querySelector("[data-cancelar-titulo]");
    if (titulo) titulo.textContent = "Cita cancelada";
    aviso("Tu cita quedó cancelada. El horario volvió a quedar libre.");
    const abrir = document.querySelector("[data-cancelar-abrir]");
    const dialog = document.querySelector("[data-cancelar-confirma]");
    if (abrir) abrir.hidden = true;
    if (dialog) dialog.hidden = true;
    const otra = document.querySelector("[data-cancelar-otra]");
    if (otra) otra.hidden = false;
  } catch (error) {
    aviso(traducir(error));
    if (si) si.disabled = false;
  }
}

function preparar(token, fila) {
  const servicio = document.querySelector("[data-cancelar-servicio]");
  const cuando = document.querySelector("[data-cancelar-cuando]");
  const extra = document.querySelector("[data-cancelar-extra]");
  if (servicio) servicio.textContent = fila.servicio || "";
  if (cuando) cuando.textContent = [fechaCita(fila.fecha), horaLegible(fila.hora)].filter(Boolean).join(" · ");
  if (extra) {
    extra.textContent = [fila.nombre, formatDuracion(fila.duracion_min), fila.precio != null ? formatPrecio(fila.precio) : "", fila.direccion || negocio.direccion].filter(Boolean).join(" · ");
  }
  const estado = document.querySelector("[data-cancelar-estado-nombre]");
  if (estado) estado.textContent = ESTADOS[fila.estado] || fila.estado || "";
  const abrir = document.querySelector("[data-cancelar-abrir]");
  const dialog = document.querySelector("[data-cancelar-confirma]");
  const si = document.querySelector("[data-cancelar-si]");
  const no = document.querySelector("[data-cancelar-no]");
  const cambiar = document.querySelector("[data-cancelar-cambiar]");
  if (fila.estado === "cancelada") {
    aviso("Esta cita ya fue cancelada.");
    return;
  }
  if (fila.estado !== "pendiente" && fila.estado !== "confirmada") {
    aviso("Esta cita ya no se puede cambiar.");
    return;
  }
  if (!fila.puede_cancelar) {
    aviso("Ya pasó el plazo para cancelar o cambiar la cita.");
    return;
  }
  aviso("");
  if (abrir) {
    abrir.hidden = false;
    abrir.addEventListener("click", () => {
      if (dialog) dialog.hidden = false;
      if (si) si.focus();
    });
  }
  if (no) no.addEventListener("click", () => {
    if (dialog) dialog.hidden = true;
    if (abrir) abrir.focus();
  });
  if (si) si.addEventListener("click", () => confirmar(token));
  if (cambiar) {
    cambiar.hidden = false;
    cambiar.addEventListener("click", () => mostrarReagendar(token, fila));
  }
}

function mostrarReagendar(token, fila) {
  const host = document.querySelector("[data-cancelar-reagendar]");
  if (!host || host.dataset.listo) return;
  host.dataset.listo = "1";
  host.hidden = false;
  const fecha = document.createElement("input");
  fecha.type = "date";
  fecha.value = fila.fecha || hoyISO();
  fecha.min = hoyISO();
  const max = sumarDias(hoyISO(), 60);
  fecha.max = max;
  const hora = document.createElement("select");
  const labF = nodo("label", "campo");
  labF.append(nodo("span", null, "Nueva fecha"), fecha);
  const labH = nodo("label", "campo");
  labH.append(nodo("span", null, "Nueva hora"), hora);
  const guardar = nodo("button", "btn", "Guardar cambio");
  guardar.type = "button";
  const nota = nodo("p", "form-error");
  const cargar = async () => {
    hora.replaceChildren();
    const db = clientePublico();
    const { data, error } = await db.rpc("horas_disponibles", {
      p_fecha: fecha.value,
      p_duracion: Number(fila.duracion_min) || 30
    });
    if (error) {
      nota.textContent = traducir(error);
      return;
    }
    const slots = (Array.isArray(data) ? data : []).map((item) => String(item.slot || "").slice(0, 5)).filter(Boolean);
    if (!slots.length) {
      const op = document.createElement("option");
      op.value = "";
      op.textContent = "Sin horarios este día";
      hora.appendChild(op);
      return;
    }
    slots.forEach((slot) => {
      const op = document.createElement("option");
      op.value = slot;
      op.textContent = horaLegible(slot);
      hora.appendChild(op);
    });
  };
  fecha.addEventListener("change", cargar);
  guardar.addEventListener("click", async () => {
    nota.textContent = "";
    if (!hora.value) {
      nota.textContent = "Elige una hora disponible.";
      return;
    }
    guardar.disabled = true;
    try {
      const db = clientePublico();
      const { error } = await db.rpc("reagendar_reserva", {
        p_token: token,
        p_fecha: fecha.value,
        p_hora: hora.value
      });
      if (error) throw error;
      window.location.reload();
    } catch (error) {
      nota.textContent = traducir(error);
      guardar.disabled = false;
    }
  });
  host.append(labF, labH, guardar, nota);
  cargar();
}

async function cargar() {
  const token = tokenDe();
  if (!token) {
    aviso("No encontramos esa cita. Revisa el enlace.");
    return;
  }
  const db = clientePublico();
  if (!db) {
    aviso("La agenda en línea no está disponible por ahora.");
    return;
  }
  const { data, error } = await db.rpc("estado_reserva", { p_token: token });
  if (error) {
    aviso(traducir(error));
    return;
  }
  const fila = filaRpc(data);
  if (!fila) {
    aviso("No encontramos esa cita.");
    return;
  }
  preparar(token, fila);
}

cargar();

import { negocio, urlPublica } from "./config.js";
import { fechaCita, horaLegible } from "./tiempo.js";

function primerNombre(nombre) {
  const limpio = String(nombre || "").replace(/\s+/g, " ").trim();
  return limpio.split(" ")[0] || "";
}

const FRASE = {
  pendiente: "quedó registrada y está pendiente de confirmación",
  confirmada: "está confirmada",
  completada: "ya se realizó. Gracias por venir a Pupilos",
  cancelada: "fue cancelada",
  no_asistio: "figura como no asistida"
};

export function mensajeCita(reserva) {
  const nombre = primerNombre(reserva.nombre);
  const servicio = reserva.servicio || reserva.servicio_nombre || "tu servicio";
  const cuando = [fechaCita(reserva.fecha), horaLegible(reserva.hora)].filter(Boolean).join(" a las ");
  const frase = FRASE[reserva.estado] || "tiene una actualización";
  const lineas = [
    "Hola " + (nombre || "") + ", te escribimos de " + negocio.nombre + ".",
    "Tu cita de " + servicio + (cuando ? " (" + cuando + ")" : "") + " " + frase + ".",
    negocio.direccion + " · " + negocio.telefonoVisible
  ];
  const activa = reserva.estado === "pendiente" || reserva.estado === "confirmada";
  const token = reserva.token || reserva.cancel_token || "";
  if (activa && token) {
    lineas.push("Si necesitas cancelarla: " + urlPublica("cancelar/?token=" + encodeURIComponent(token)));
  }
  if (reserva.estado === "cancelada" && token) {
    lineas.push("Detalle: " + urlPublica("cancelar/?token=" + encodeURIComponent(token)));
  }
  return lineas.filter(Boolean).join("\n");
}

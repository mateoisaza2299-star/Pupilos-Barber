export const ZONA = "America/Bogota";

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const DIAS_CITA = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const CORTOS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MESES_CITA = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

export function hoyISO(fecha) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: ZONA,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(fecha || new Date());
}

export function sumarDias(iso, dias) {
  const [anio, mes, dia] = String(iso || "").split("-").map(Number);
  const fecha = new Date(Date.UTC(anio, mes - 1, dia + dias));
  const m = String(fecha.getUTCMonth() + 1).padStart(2, "0");
  const d = String(fecha.getUTCDate()).padStart(2, "0");
  return fecha.getUTCFullYear() + "-" + m + "-" + d;
}

export function diaSemanaISO(iso) {
  const [anio, mes, dia] = String(iso || "").split("-").map(Number);
  if (!anio || !mes || !dia) return -1;
  return new Date(Date.UTC(anio, mes - 1, dia)).getUTCDay();
}

export function aMinutos(hhmm) {
  const [hora, minuto] = String(hhmm || "0:0").slice(0, 5).split(":").map(Number);
  return (hora || 0) * 60 + (minuto || 0);
}

export function horaLegible(hhmm) {
  const total = aMinutos(hhmm);
  const hora = Math.floor(total / 60);
  const minuto = total % 60;
  const sufijo = hora < 12 ? "a. m." : "p. m.";
  const doce = hora % 12 === 0 ? 12 : hora % 12;
  return doce + ":" + String(minuto).padStart(2, "0") + " " + sufijo;
}

export function fechaLegible(iso) {
  const partes = String(iso || "").split("-").map(Number);
  if (partes.length < 3 || !partes[0]) return "";
  const dia = diaSemanaISO(iso);
  return DIAS[dia] + " " + partes[2] + " " + MESES[partes[1] - 1];
}

export function fechaCita(iso) {
  const partes = String(iso || "").split("-").map(Number);
  if (partes.length < 3 || !partes[0]) return "";
  const dia = diaSemanaISO(iso);
  if (dia < 0) return "";
  return DIAS_CITA[dia] + " " + partes[2] + " de " + MESES_CITA[partes[1] - 1];
}

export function fechaCorta(iso) {
  const partes = String(iso || "").split("-").map(Number);
  if (!partes[0]) return "";
  return CORTOS[diaSemanaISO(iso)] + " " + partes[2];
}

export function instanteBogota(iso, hhmm) {
  const [anio, mes, dia] = String(iso).split("-").map(Number);
  const minutos = aMinutos(hhmm);
  return Date.UTC(anio, mes - 1, dia, Math.floor(minutos / 60) + 5, minutos % 60);
}

export function lunesDe(iso) {
  const dia = diaSemanaISO(iso);
  const delta = dia === 0 ? -6 : 1 - dia;
  return sumarDias(iso, delta);
}

export function hhmmCorto(valor) {
  const coincidencia = /^(\d{1,2}):(\d{2})/.exec(String(valor || ""));
  if (!coincidencia) return "";
  return String(coincidencia[1]).padStart(2, "0") + ":" + coincidencia[2];
}

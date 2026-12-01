const TABLA = [
  ["reservas cerradas", "La agenda en línea no está disponible por ahora. Intenta de nuevo en unos minutos."],
  ["celular invalido", "Revisa tu celular: 10 dígitos y empieza por 3."],
  ["nombre invalido", "Escribe tu nombre."],
  ["horario no disponible", "Esa hora acaba de ocuparse. Elige otra."],
  ["servicio no disponible", "Ese servicio ya no está disponible. Elige otro."],
  ["limite de citas", "Ya tienes 3 citas activas con este celular. Cancela una o espera a que se cumpla para reservar otra."],
  ["falta autorizacion", "Debes aceptar el tratamiento de datos para reservar."],
  ["cita no encontrada", "No encontramos esa cita."],
  ["cita no cancelable", "Esta cita ya no se puede cancelar."],
  ["fuera de plazo", "Ya pasó el plazo para cancelar o cambiar la cita."],
  ["no autorizado", "No tienes permiso para ver esta información."],
  ["schema cache", "La agenda en línea no está disponible por ahora."],
  ["could not find", "La agenda en línea no está disponible por ahora."],
  ["permission denied", "La agenda en línea no está disponible por ahora."],
  ["42501", "La agenda en línea no está disponible por ahora."]
];

export function traducir(error) {
  const texto = String((error && (error.message || error.details)) || error || "").toLowerCase();
  if (/failed to fetch|networkerror|load failed/i.test(texto)) {
    return "No pudimos conectar. Revisa tu internet e inténtalo de nuevo.";
  }
  const hallado = TABLA.find(([clave]) => texto.includes(clave));
  return hallado ? hallado[1] : "No pudimos completar la acción. Intenta de nuevo.";
}

export function celularValido(valor) {
  let digitos = String(valor || "").replace(/\D/g, "");
  if (digitos.startsWith("57") && digitos.length === 12) digitos = digitos.slice(2);
  if (digitos.length === 10 && digitos.startsWith("3")) return { ok: true, digitos };
  return { ok: false, digitos };
}

export function nombreValido(valor) {
  const nombre = String(valor || "").replace(/\s+/g, " ").trim();
  if (nombre.length < 2 || nombre.length > 80) return "";
  return nombre;
}

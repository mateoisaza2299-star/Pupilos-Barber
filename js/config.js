const WHATSAPP = "573227192923";

export const negocio = {
  nombre: "Pupilos Barber",
  ciudad: "Funza, Cundinamarca",
  direccion: "Cra. 6 #23-70, Zuame, Funza",
  whatsapp: WHATSAPP,
  telefonoVisible: "322 719 2923",
  maps: "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent("Cra 6 #23-70 Funza"),
  mensajeWhatsApp: "Hola, quiero información sobre Pupilos Barber.",
  supabase: {
    url: "https://mjnntlrttvvxlpbcwpoa.supabase.co",
    key: "sb_publishable_xuksJeAjPRKyIXWkoZr77A_HZYQ0OfE"
  }
};

export function reservasEnLinea() {
  const caja = negocio.supabase;
  return Boolean(caja && String(caja.url).trim() && String(caja.key).trim());
}

export function urlPublica(ruta) {
  const meta = document.querySelector('meta[name="pupilos-raiz"]');
  const raiz = (meta && meta.content) || "./";
  return new URL(ruta, new URL(raiz, window.location.href)).href;
}

export function formatPrecio(valor) {
  if (valor == null || valor === "") return "";
  const n = Number(valor);
  if (!Number.isFinite(n)) return "";
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0
  }).format(n);
}

export function formatDuracion(minutos) {
  const n = Math.round(Number(minutos));
  if (!Number.isFinite(n) || n <= 0) return "";
  const horas = Math.floor(n / 60);
  const resto = n % 60;
  if (horas && resto) return horas + " h " + resto + " min";
  if (horas) return horas + " h";
  return resto + " min";
}

export function enlaceWhatsapp(telefono, texto) {
  let digitos = String(telefono || "").replace(/\D/g, "");
  if (digitos.startsWith("57") && digitos.length === 12) digitos = digitos.slice(2);
  if (digitos.length !== 10) return "";
  return "https://api.whatsapp.com/send?phone=57" + digitos + "&text=" + encodeURIComponent(texto || "");
}

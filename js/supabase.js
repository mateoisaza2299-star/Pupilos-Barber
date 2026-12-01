import { negocio, reservasEnLinea } from "./config.js";

let publico = null;
let admin = null;

function libreria() {
  return window.supabase && typeof window.supabase.createClient === "function" ? window.supabase : null;
}

export function clientePublico() {
  if (!reservasEnLinea()) return null;
  const lib = libreria();
  if (!lib) return null;
  if (!publico) {
    const caja = negocio.supabase;
    publico = lib.createClient(String(caja.url).trim(), String(caja.key).trim(), {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false
      }
    });
  }
  return publico;
}

export function clienteAdmin() {
  if (!reservasEnLinea()) return null;
  const lib = libreria();
  if (!lib) return null;
  if (!admin) {
    const caja = negocio.supabase;
    admin = lib.createClient(String(caja.url).trim(), String(caja.key).trim(), {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storage: window.sessionStorage,
        storageKey: "pupilos-admin-auth"
      }
    });
  }
  return admin;
}

export async function registrarEvento(tipo, servicio) {
  const db = clientePublico();
  if (!db) return;
  try {
    await db.rpc("registrar_evento", {
      p_tipo: tipo,
      p_servicio: servicio ? String(servicio).slice(0, 80) : null
    });
  } catch (error) {
    /* la medición no debe interrumpir la página */
  }
}

export function filaRpc(data) {
  let fila = Array.isArray(data) ? data[0] : data;
  if (typeof fila === "string") {
    try {
      fila = JSON.parse(fila);
    } catch (error) {
      return null;
    }
  }
  return fila || null;
}

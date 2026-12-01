import { clienteAdmin } from "./supabase.js";

const form = document.querySelector("[data-login]");
const errorBox = document.querySelector("[data-login-error]");
const submit = document.querySelector("[data-login-submit]");

function fail(mensaje) {
  if (!errorBox) return;
  errorBox.hidden = !mensaje;
  errorBox.textContent = mensaje || "";
}

function restaurar() {
  if (!submit) return;
  submit.disabled = false;
  submit.textContent = "Entrar";
}

function esRed(error) {
  const mensaje = String((error && error.message) || "");
  return (typeof navigator !== "undefined" && navigator.onLine === false) || /failed to fetch|networkerror|load failed/i.test(mensaje);
}

async function esBarbero(db) {
  const sesion = await db.auth.getSession();
  const user = sesion.data && sesion.data.session && sesion.data.session.user;
  if (!user) return "credenciales";
  const consulta = await db.from("admins").select("id, nombre").eq("id", user.id).maybeSingle();
  if (consulta.error) return esRed(consulta.error) ? "red" : "permisos";
  const fila = Array.isArray(consulta.data) ? consulta.data[0] : consulta.data;
  if (!fila) return "sinfila";
  return "ok";
}

async function entrar(db) {
  const tipo = await esBarbero(db);
  if (tipo === "ok") {
    window.location.replace("admin.html");
    return;
  }
  if (tipo === "sinfila") await db.auth.signOut();
  if (tipo === "credenciales") fail("Correo o contraseña incorrectos.");
  else if (tipo === "sinfila") fail("Tu cuenta no tiene acceso a este panel.");
  else if (tipo === "permisos") fail("No pudimos verificar el acceso.");
  else fail("No pudimos conectar. Revisa tu internet e inténtalo de nuevo.");
  restaurar();
}

if (form) {
  form.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    fail("");
    const datos = new FormData(form);
    if (submit) {
      submit.disabled = true;
      submit.textContent = "Entrando…";
    }
    const db = clienteAdmin();
    if (!db) {
      fail("El panel no está disponible por ahora.");
      restaurar();
      return;
    }
    let acceso;
    try {
      acceso = await db.auth.signInWithPassword({
        email: String(datos.get("email") || "").trim(),
        password: String(datos.get("password") || "")
      });
    } catch (error) {
      fail("No pudimos conectar. Revisa tu internet e inténtalo de nuevo.");
      restaurar();
      return;
    }
    if (acceso.error) {
      const mensaje = String(acceso.error.message || "");
      if (/email not confirmed/i.test(mensaje)) fail("Debes confirmar tu correo.");
      else if (esRed(acceso.error)) fail("No pudimos conectar. Revisa tu internet e inténtalo de nuevo.");
      else fail("Correo o contraseña incorrectos.");
      restaurar();
      return;
    }
    await entrar(db);
  });
}

const ver = document.querySelector("[data-ver-clave]");
if (ver && form) {
  ver.addEventListener("click", () => {
    const campo = form.querySelector('input[name="password"]');
    if (!campo) return;
    const visible = campo.type === "password";
    campo.type = visible ? "text" : "password";
    ver.setAttribute("aria-pressed", visible ? "true" : "false");
    ver.textContent = visible ? "Ocultar" : "Mostrar";
  });
}

async function boot() {
  const params = new URLSearchParams(window.location.search);
  if (params.get("error") === "permisos") fail("No pudimos verificar el acceso.");
  const db = clienteAdmin();
  if (!db) return;
  const { data } = await db.auth.getSession();
  if (data && data.session && params.get("error") !== "permisos") entrar(db);
}

boot();

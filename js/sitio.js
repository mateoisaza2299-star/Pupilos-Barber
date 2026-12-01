import { negocio } from "./config.js";
import { registrarEvento } from "./supabase.js";

const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function $(id) {
  return document.getElementById(id);
}

function all(sel) {
  return [...document.querySelectorAll(sel)];
}

function carrusel() {
  const slides = all(".sl");
  const dots = document.querySelector(".dots");
  if (!slides.length || !dots) return;
  let n = 0;
  let timer = 0;
  const go = (i) => {
    n = (i + slides.length) % slides.length;
    slides.forEach((slide, j) => {
      slide.classList.toggle("on", j === n);
      if (dots.children[j]) dots.children[j].setAttribute("aria-current", j === n ? "true" : "false");
    });
  };
  slides.forEach((_, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("aria-label", "Imagen " + (i + 1));
    b.addEventListener("click", () => {
      go(i);
      window.clearInterval(timer);
    });
    dots.appendChild(b);
  });
  go(0);
  if (!reduced) timer = window.setInterval(() => go(n + 1), 4500);
}

function revelar() {
  const items = all(".rv");
  if (!items.length) return;
  if (!("IntersectionObserver" in window)) {
    items.forEach((el) => el.classList.add("in"));
    return;
  }
  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("in");
      io.unobserve(entry.target);
    });
  }, { threshold: 0.15 });
  items.forEach((el) => io.observe(el));
}

function progreso() {
  const barra = $("barra");
  if (!barra || reduced) return;
  const alBajar = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    barra.style.transform = "scaleX(" + (max > 0 ? window.scrollY / max : 0) + ")";
  };
  window.addEventListener("scroll", alBajar, { passive: true });
  alBajar();
  const car = document.querySelector(".car");
  const hero = document.querySelector(".hero");
  if (!car || !hero) return;
  hero.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    const r = hero.getBoundingClientRect();
    car.style.translate = ((e.clientX - r.left) / r.width - 0.5) * 18 + "px " + ((e.clientY - r.top) / r.height - 0.5) * 18 + "px";
  });
  hero.addEventListener("pointerleave", () => {
    car.style.translate = "0 0";
  });
}

function visitaUnaVez() {
  if (document.body.dataset.pagina !== "inicio") return;
  try {
    if (sessionStorage.getItem("pupilos_visita")) return;
    sessionStorage.setItem("pupilos_visita", "1");
  } catch (error) {
    return;
  }
  registrarEvento("visita");
}

function medirEnlaces() {
  document.addEventListener("click", (evento) => {
    const mapa = evento.target.closest("[data-mapa]");
    const llamar = evento.target.closest("[data-llamar]");
    const wa = evento.target.closest("[data-wa]");
    if (mapa) registrarEvento("clic_mapa");
    if (llamar) registrarEvento("clic_llamar");
    if (wa) registrarEvento("clic_whatsapp");
  });
}

function instalar() {
  const sheet = $("sheet");
  if (!sheet) return;
  let evento = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    evento = e;
  });
  if ("serviceWorker" in navigator) {
    const meta = document.querySelector('meta[name="pupilos-raiz"]');
    const raiz = (meta && meta.content) || "./";
    const sw = new URL("sw.js", new URL(raiz, window.location.href)).href;
    navigator.serviceWorker.register(sw).catch(() => {});
  }
  all("[data-app]").forEach((boton) => {
    boton.addEventListener("click", (e) => {
      e.preventDefault();
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
      sheet.replaceChildren();
      const titulo = document.createElement("h3");
      titulo.textContent = "Pupilos Barber en tu celular";
      const texto = document.createElement("p");
      texto.textContent = evento
        ? "Instálala y ábrela desde tu pantalla de inicio."
        : ios
          ? "En Safari: toca Compartir y luego “Agregar a inicio”."
          : "En el menú del navegador busca “Instalar app” o “Agregar a pantalla principal”.";
      const fila = document.createElement("div");
      fila.className = "row";
      if (evento) {
        const inst = document.createElement("button");
        inst.type = "button";
        inst.className = "btn";
        inst.id = "inst";
        inst.textContent = "Instalar";
        fila.appendChild(inst);
      }
      const cerrar = document.createElement("button");
      cerrar.type = "button";
      cerrar.className = "btn o";
      cerrar.id = "cerrar";
      cerrar.textContent = "Cerrar";
      fila.append(cerrar);
      sheet.append(titulo, texto, fila);
      sheet.hidden = false;
    });
  });
  sheet.addEventListener("click", (e) => {
    if (e.target.id === "cerrar") sheet.hidden = true;
    if (e.target.id === "inst" && evento) {
      evento.prompt();
      evento = null;
      sheet.hidden = true;
    }
  });
}

document.querySelectorAll("[data-anio]").forEach((el) => {
  el.textContent = negocio.nombre;
});

carrusel();
revelar();
progreso();
visitaUnaVez();
medirEnlaces();
instalar();

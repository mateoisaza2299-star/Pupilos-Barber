import { formatPrecio, formatDuracion } from "./config.js";
import { clientePublico, registrarEvento } from "./supabase.js";
import { traducir } from "./errores.js";
import { nodo, fotoSegura } from "./dom.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function iniciar() {
  const host = document.querySelector("[data-ficha]");
  if (!host) return;
  const id = new URLSearchParams(window.location.search).get("id") || "";
  if (!UUID.test(id)) {
    host.replaceChildren(nodo("p", null, "No encontramos ese servicio."));
    return;
  }
  const db = clientePublico();
  if (!db) {
    host.replaceChildren(nodo("p", null, "No pudimos cargar el servicio."));
    return;
  }
  const { data, error } = await db.from("servicios").select("*").eq("id", id).maybeSingle();
  if (error) {
    host.replaceChildren(nodo("p", null, traducir(error)));
    return;
  }
  const servicio = Array.isArray(data) ? data[0] : data;
  if (!servicio) {
    host.replaceChildren(nodo("p", null, "Este servicio no está disponible."));
    return;
  }
  document.title = servicio.nombre + " · Pupilos Barber";
  registrarEvento("clic_servicio", servicio.nombre);
  const foto = document.querySelector("[data-ficha-foto]");
  const src = fotoSegura(servicio.foto);
  if (foto) {
    foto.replaceChildren();
    if (src) {
      const img = document.createElement("img");
      img.src = src;
      img.alt = servicio.nombre;
      foto.appendChild(img);
    } else {
      foto.textContent = servicio.categoria || "Pupilos";
    }
  }
  host.replaceChildren();
  if (servicio.categoria) host.appendChild(nodo("p", "eye", servicio.categoria));
  host.appendChild(nodo("h1", null, servicio.nombre));
  if (servicio.descripcion) host.appendChild(nodo("p", null, servicio.descripcion));
  const precio = formatPrecio(servicio.precio);
  host.appendChild(nodo("p", null, [formatDuracion(servicio.duracion_min), precio || "Precio por confirmar"].filter(Boolean).join(" · ")));
  const fila = nodo("div", "row");
  const reservar = nodo("a", "btn", "Reservar este servicio");
  reservar.href = "index.html?servicio=" + encodeURIComponent(servicio.id) + "#reserva";
  const volver = nodo("a", "btn o", "Ver todos");
  volver.href = "index.html#servicios";
  fila.append(reservar, volver);
  host.appendChild(fila);
}

iniciar();

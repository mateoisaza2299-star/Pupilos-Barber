export function nodo(tag, clase, texto) {
  const el = document.createElement(tag);
  if (clase) el.className = clase;
  if (texto != null) el.textContent = texto;
  return el;
}

export function fotoSegura(valor) {
  const v = String(valor || "").trim();
  if (!v) return "";
  if (/^https:\/\//i.test(v)) return v;
  if (/^(pwa\/|img\/|\.\/|\.\.\/)/.test(v) && !v.includes("..\\")) return v;
  return "";
}

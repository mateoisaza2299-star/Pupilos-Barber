# Pupilos Barber — contexto para agentes

Cliente: Pupilos Barber (Cra 6 #23-70, Zuame, Funza; barbero Miguel). Agencia: Optionext.

## Estado
Sitio estático con reservas, consulta por token, cancelación y panel del barbero (`admin.html`). Supabase se usa solo con la clave publishable de `js/config.js` y las RPC de `sql/`. Si las tablas ya existen pero la web no lee el catálogo, ejecutar `sql/04-permisos-tablas.sql` (faltaban los GRANT; las policies solas devuelven 42501).

## Reglas de negocio
- Solo el barbero inicia sesión (visitas y reservas del día).
- Clientes navegan y reservan sin cuenta y ven el estado de su cita sin login.
- Sin Galería, Equipo ni botón flotante de WhatsApp.

## Pendiente deseado
Carrusel en portada, ficha por servicio, página de historia desde Nosotros, transiciones estilo premium, dashboard con visitas e interacciones por servicio.

## Reglas de trabajo
- Diseño propio guiado por el logo; no un reskin de otra plantilla.
- Sin secretos en el repo. Cambios mínimos y verificables; GitHub Pages (sitio estático).

## Backend (Supabase de Pupilos, cuenta separada)
- URL: https://mjnntlrttvvxlpbcwpoa.supabase.co — clave publishable en `js/config.js` (nunca service_role).
- Esquema en `sql/` (01 esquema, 02 datos iniciales, 03 crear barbero). Un solo barbero; sin fidelidad.
- Panel de referencia: repo `mateoisaza2299-star/La-mansion-barbers` (admin.html, js/admin.js, js/reservas.js, cancelar/). Copiar sus funciones sin fidelidad, sin multi-sede y sin barberos múltiples.
- WhatsApp de la barbería: 3227192923 (avisos al cliente por enlace wa.me/api.whatsapp.com con mensaje armado).

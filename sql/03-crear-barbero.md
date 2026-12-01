# Crear el acceso del barbero (Miguel)
1. Supabase > Authentication > Users > "Add user" (correo + contraseña, marcar "Auto confirm").
2. Copiar el UUID del usuario y ejecutar en el SQL Editor:
   insert into public.admins (id, nombre) values ('<UUID>', 'Miguel');
3. Authentication > Sign In / Providers: desactivar "Allow new users to sign up" para que nadie más cree cuentas.

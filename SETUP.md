# Cómo poner GauchoAI online, con nube y lectura de fotos

Tiempo estimado: 45–60 minutos la primera vez. No hace falta programar: es copiar y pegar.

## Paso 1 · Publicar la página (GitHub Pages) — gratis

1. En github.com: **New repository** → nombre `gauchoai` → **Public** → **Create repository**.
2. **Add file → Upload files** → arrastrá todo el contenido de esta carpeta (incluida la carpeta `supabase`) → **Commit changes**.
3. **Settings → Pages** → *Branch*: `main`, carpeta `/ (root)` → **Save**.
4. En 1–2 minutos queda en `https://gregogaravaglia.github.io/gauchoai/`.

Hasta acá funciona en modo local: cada celular guarda lo suyo y no se leen fotos con IA.

**Instalar en el celular:** en Android, abrí el link en Chrome y tocá **Instalar como app**. En iPhone, abrilo en Safari → **Compartir** → **Agregar a inicio**.

## Paso 2 · Base de datos y cuentas (Supabase) — gratis para empezar

1. Creá una cuenta en supabase.com → **New project**. Nombre: `gauchoai`. Región: **South America (São Paulo)**, la más cercana a Argentina. Guardá la contraseña de la base en un lugar seguro.
2. **SQL Editor → New query** → pegá todo `supabase/schema.sql` → **Run**. Tiene que decir *Success*. (Si actualizás GauchoAI más adelante, volvé a correr el archivo nuevo: no borra datos.)
3. **Authentication → URL Configuration**:
   - *Site URL*: `https://gregogaravaglia.github.io/gauchoai/`
   - *Redirect URLs*: agregá la misma dirección.
4. **Project Settings → API**: copiá **Project URL** y **anon public key**.
5. En GitHub, abrí `config.js` → el lápiz para editar → pegá los dos valores entre las comillas → **Commit**.

Desde ese momento la página pide email y contraseña, guarda todo en la nube y los equipos se unen con el código.

> La *anon key* es pública y puede estar en GitHub: la seguridad la dan las reglas de `schema.sql`.
> La **service_role key NUNCA** va en `config.js` ni en GitHub.

## Paso 3 · Lectura de fotos con IA (API de Claude) — se paga por uso

1. Entrá a la Claude Console (platform.claude.com) con tu cuenta → **Billing** → cargá crédito (por ejemplo US$10).
2. **Limits**: poné un tope de gasto mensual. Así nunca te llega una cuenta sorpresa.
3. **API Keys → Create key** → copiala (empieza con `sk-ant-`). No la pegues en ningún archivo de GitHub.
4. En Supabase: **Edge Functions → Deploy a new function → Via editor**. Nombre: `leer-planilla`. Pegá el contenido de `supabase/functions/leer-planilla/index.ts` → **Deploy**.
5. **Edge Functions → Secrets** → agregá:
   - `ANTHROPIC_API_KEY` = tu clave `sk-ant-…`
   - `MAX_LECTURAS_POR_DIA` = `40` (tope por persona; cambialo si querés)
   - (opcional) `CLAUDE_MODEL` = `claude-haiku-5-5` para gastar menos, o dejalo vacío para usar `claude-sonnet-5-5`.

Listo: el botón **Subir foto** ahora lee planillas para cualquier usuario con sesión iniciada, y lo paga tu crédito de API.

## Probar

1. Abrí el link → **Crear cuenta** → confirmá el mail → entrá.
2. Creá el establecimiento → subí una foto de una planilla real.
3. En otro celular, con otra cuenta → **Unirme con código** → entra como *Personal de campo*: ve caravanas y vacías, pero no toros ni costos.
4. Desde tu cuenta, en **Equipo**, cambiale el rol (por ejemplo a Veterinario/a) → al recargar, ve las rondas completas pero no los costos.

## Si algo falla

- *"No pude leer la foto"*: revisá en Supabase → Edge Functions → `leer-planilla` → **Logs**.
- No llega el mail de confirmación: el servicio de mails gratis de Supabase tiene un límite bajo por hora; para muchos usuarios conviene configurar un servicio propio (Authentication → SMTP Settings).
- El proyecto gratis de Supabase se pausa tras una semana sin uso: entrá al panel y tocá **Restore**.

# Flux

## Objetivo
Tracker de ciclo menstrual **personal**, hecho a la medida de una sola persona: ella tiene ciclos irregulares y siempre se le atrasan, nunca se le adelantan. La app reemplaza a Flo, que en ~2 años no mejoró su predicción. Requisitos:
- **100 % gratis:** Vercel Hobby + Supabase free.
- **Privada:** RLS por usuario, sin analytics de terceros, sin datos en URLs.
- **Android** como PWA instalable. No hay soporte iPhone.

La app aprende solo de sus datos, la anima a registrar y le da insights. La temperatura basal (BBT) es opcional.

Modos:
- **Entender y predecir** (principal).
- **Evitar embarazo** (opcional, con máximo cuidado). En este modo el modelo aprendido **nunca** decide días "seguros": solo reglas sintotérmicas estrictas.

## Cómo funciona
- `src/lib/engine.ts`: todo el motor, en TS puro y sin dependencias. Tests en `src/lib/engine.test.ts` (`npm test`).
  - **Calendario:** modelo bayesiano Normal-Inverse-Gamma sobre el log de la duración (sesgo a la derecha). Ciclos recientes pesan más (vida media 8 ciclos) y los ciclos > 100 días se ignoran. Devuelve rangos 50/80 % y la mediana. Si el período no llega, condiciona a "≥ día actual" para que el rango avance.
  - **BBT / LH:** regla 3-sobre-6. Detectada la ovulación, predicción = ovulación + fase lútea aprendida de ella.
  - **Modo evitar:**
    - Post-ovulatorio: solo con **doble control** (temperatura + pico de moco + 1 día). Solo-temperatura dio falsos "seguros" en la prueba de estrés, por eso no basta.
    - Excepción de la 4ª temperatura: más estricta que Sensiplan (también ≥ +0,2 °C).
    - Pre-ovulatorio: regla de 5 días / −8, solo si cada día tiene sangrado o moco "seco" registrado. No registrar ≠ seco.
  - `backtest()`: walk-forward que se muestra en Ajustes.
- UI: `src/app/page.tsx` (inicio), `log/` (registro diario), `settings/` (modo, BBT, push, importar fechas, exportar JSON). Server actions en `src/app/actions.ts`.
- Auth: Supabase email + contraseña, cookies con `@supabase/ssr`, sesión refrescada en `src/proxy.ts`.
- Recordatorios: Vercel Schedules (`vercel.json`, 06:00 y 21:00 America/Guayaquil) → `src/app/api/cron/[kind]/route.ts`, protegido con `CRON_SECRET`. Los endpoints push pasan por allowlist anti-SSRF (`isValidPush`).
- Esquema: `supabase/migrations/`. Tablas `profiles`, `daily_logs` (un registro por día), `push_subscriptions`. Los ciclos se derivan de los registros, no se guardan.

## Estado actual (2026-12-01)
- Desplegado en https://flux-psi-two.vercel.app (Vercel `alejololer-s-projects/flux`, Node 24 fijado en `engines`: con Node 26 el build no carga el binario SWC de Linux).
- Supabase: proyecto `cokuzavfwxlnvykpovrm` (us-east-1), migración aplicada. Auth sin confirmación de email, contraseña ≥ 8. **Registro abierto todavía.**
- Probado end-to-end en local contra la base real. En producción se verificó: redirects, cron (401 sin secreto) y RLS (anónimo no lee ni escribe).
- **Sin probar:** notificaciones push en un teléfono real (el navegador integrado no registra service workers).
- Código en https://github.com/Alejololer/flux (público); cada push a `main` despliega a producción.

## Próximos pasos
1. Ella crea su cuenta, instala la PWA y activa notificaciones. Verificar que llegue el push.
2. Cerrar el registro: `enable_signup = false` en `supabase/config.toml` → `npx supabase config push`. Revisar el diff: solo debe cambiar eso.
3. Importar historial: por ahora, fechas pegadas en Ajustes. Escribir el importador del JSON de Flo cuando llegue el archivo (formato no documentado: inspeccionarlo primero).
4. Con historial real, revisar la precisión en Ajustes vs. baselines. Afinar priors / `HALF_LIFE` solo con evidencia.
5. Opcional: backtest que incluya BBT, insights en lenguaje natural con LLM local (PC con RTX, no 24/7: debe *jalar* datos, nunca ser dependencia), gráfico de calendario mensual.

## Comandos
- `npm run dev` / `npm test` / `npm run lint` / `npx tsc --noEmit`
- Deploy: automático con cada push a `main` (GitHub ↔ Vercel conectados). Manual si hace falta: `npx vercel@latest deploy --prod` (el CLI global es viejo y no conoce Schedules).
- Secretos en `.env.local` (no se commitea). Las mismas variables están en Vercel (production + preview).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

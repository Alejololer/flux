# Flux

Tracker de ciclo personal que aprende solo de sus datos. Next.js (PWA, Android) en Vercel + Supabase free.

## Cómo predice
- **Calendario:** modelo bayesiano (Normal-Inverse-Gamma sobre log de la duración → sesgo a la derecha), los ciclos recientes pesan más. Da rangos 50 % / 80 %, no un solo día. Si el período no llega, el rango se recalcula cada día.
- **Temperatura basal / LH:** cuando la regla 3-sobre-6 (o un LH+) detecta ovulación, la predicción pasa a ser ovulación + *su* fase lútea aprendida, que varía mucho menos que la folicular.
- **Modo evitar embarazo:** reglas sintotérmicas estrictas, nunca el modelo aprendido. Un día es "no fértil" solo con doble control (temperatura + pico de moco + margen) o en los primeros días con sangrado/moco seco registrado. Más estricto que Sensiplan en la excepción de la 4ª temperatura. **No es un anticonceptivo certificado.**
- Todo vive en `src/lib/engine.ts` (TS puro, sin dependencias). Tests: `npm test`.

## Setup
1. `npx supabase login`, `npx supabase link --project-ref <ref>`, `npx supabase db push`.
2. `.env.local`: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `CRON_SECRET` (las mismas en Vercel).
3. `npm run dev` → http://localhost:3000. Deploy: automático con cada push a `main`.
4. Recordatorios: Vercel Schedules (`vercel.json`), 06:00 y 21:00 hora de Ecuador.

## Pendiente
- Importador del JSON de Flo: se escribe al ver el archivo real (mientras, Ajustes → pegar fechas de inicio).
- Insights en lenguaje natural con LLM local (PC con Ollama): opcional.

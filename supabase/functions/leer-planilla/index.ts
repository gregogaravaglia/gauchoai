// GauchoAI · función "leer-planilla"
// Recibe fotos de una planilla (IATF o tacto), se las manda a Claude y devuelve las filas en JSON.
// La clave de la API de Claude queda acá, en el servidor: nunca llega al navegador.
import { createClient } from "npm:@supabase/supabase-js@2.119.0";

const ANTHROPIC_API_KEY = Deno.env.get("ANTHROPIC_API_KEY") ?? "";
const MODEL = Deno.env.get("CLAUDE_MODEL") ?? "claude-sonnet-5-5";
const MAX_POR_DIA = Number(Deno.env.get("MAX_LECTURAS_POR_DIA") ?? "40");

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...cors, "content-type": "application/json" } });

const COMUN = `Sheets may also be in Portuguese (brinco = ear tag, touro = bull, novilha = vaquillona, prenhe = preñada, vazia = vacía, diagnóstico = tacto).`;
const PROMPTS: Record<string, (y: string) => string> = {
  iatf: (year) => `You are reading photo(s) of a handwritten cattle fixed-time artificial insemination (IATF) record sheet from a ranch in Argentina or Uruguay. Text is usually Spanish, often abbreviated. ${COMUN}
Extract every animal row you can see. Do not invent rows. Keep ear-tag numbers exactly as written (letters, dashes, spaces).
Abbreviations: "vaq", "vq", "nov" = vaquillona; "v", "vaca", "mult" = vaca. A bull may be written as a name, code or straw (pajuela) reference.
Dates are day/month. If a year is missing assume ${year}. Use YYYY-MM-DD or "" if unknown. A date or technician written once at the top applies to all rows.
If a cell is empty, or you cannot read it with reasonable confidence, leave that field as an empty string "". Do not guess: the user fills in blanks by hand.
Reply with ONLY this JSON:
{"header":{"ranch":"","date":"","technician":""},"rows":[{"tag":"","category":"vaca|vaquillona","date":"","bull":"","technician":"","notes":""}]}`,
  tacto: (year) => `You are reading photo(s) of a handwritten cattle pregnancy-check sheet (tacto rectal or ecografía) from a ranch in Argentina or Uruguay, done weeks after a fixed-time insemination round. Text is usually Spanish, often abbreviated. ${COMUN}
Extract every animal row. Do not invent rows. Keep ear-tag numbers exactly as written.
Result: "P", "+", "preñ", "pr", "sí", a number of days or a size (e.g. "60d", "cabeza", "cuerpo", "cola", "chica", "grande") = preñada; "V", "-", "vac", "0", "no" = vacía. Put any extra detail (days of gestation, cabeza/cuerpo/cola, observations) in "notes".
Dates are day/month. If a year is missing assume ${year}. Use YYYY-MM-DD or "". A date written once at the top applies to all rows.
If a cell is empty, or you cannot read it with reasonable confidence, leave that field as an empty string "". Do not guess: the user fills in blanks by hand.
Reply with ONLY this JSON:
{"header":{"date":""},"rows":[{"tag":"","result":"preñada|vacía|","notes":""}]}`,
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  if (!ANTHROPIC_API_KEY) return json({ error: "Falta ANTHROPIC_API_KEY en los secretos de Supabase" }, 500);

  // 1. Solo usuarios con sesión iniciada.
  const auth = req.headers.get("Authorization") ?? "";
  const url = Deno.env.get("SUPABASE_URL")!;
  const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const { data: u } = await userClient.auth.getUser();
  if (!u?.user) return json({ error: "Iniciá sesión" }, 401);

  // 2. Validar lo que llega.
  let body: { kind?: string; year?: string; images?: string[] };
  try { body = await req.json(); } catch { return json({ error: "bad json" }, 400); }
  const kind = body.kind === "tacto" ? "tacto" : "iatf";
  const year = /^\d{4}$/.test(body.year ?? "") ? body.year! : String(new Date().getFullYear());
  const images = Array.isArray(body.images) ? body.images : [];
  if (!images.length || images.length > 4) return json({ error: "Mandá entre 1 y 4 fotos" }, 400);
  if (images.some((i) => typeof i !== "string" || i.length > 7_000_000)) return json({ error: "Foto demasiado grande" }, 413);

  // 3. Tope diario por usuario, para que nadie te gaste la API.
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const desde = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count } = await admin.from("lecturas").select("id", { count: "exact", head: true })
    .eq("user_id", u.user.id).gte("created_at", desde);
  if ((count ?? 0) >= MAX_POR_DIA) return json({ error: "Llegaste al máximo de lecturas por hoy" }, 429);

  // 4. Preguntarle a Claude.
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 8000,
      messages: [{
        role: "user",
        content: [
          ...images.map((data) => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data } })),
          { type: "text", text: PROMPTS[kind](year) },
        ],
      }],
    }),
  });
  if (!r.ok) {
    console.error("Claude API", r.status, await r.text());
    return json({ error: "Claude no respondió (" + r.status + ")" }, r.status === 429 ? 429 : 502);
  }
  await admin.from("lecturas").insert({ user_id: u.user.id, kind });
  const out = await r.json();
  const text = (out.content ?? []).filter((b: { type: string }) => b.type === "text").map((b: { text: string }) => b.text).join("");
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return json({ error: "No pude leer la planilla" }, 502);
  try { return json(JSON.parse(m[0])); } catch { return json({ error: "Respuesta inválida" }, 502); }
});

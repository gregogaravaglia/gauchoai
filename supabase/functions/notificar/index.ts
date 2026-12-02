// GauchoAI · función "notificar"
// Manda notificaciones push a los celulares del equipo cuando alguien carga una IATF, un tacto o una lluvia,
// y permite que los administradores manden novedades a todos.
// Claves (en Edge Functions → Secrets): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:tu@mail.com),
// ADMIN_EMAILS (mails separados por coma que pueden mandar novedades).
import { createClient } from "npm:@supabase/supabase-js@2.119.0";
import webpush from "npm:web-push@3.6.7";

const PUB = Deno.env.get("VAPID_PUBLIC_KEY") ?? "";
const PRIV = Deno.env.get("VAPID_PRIVATE_KEY") ?? "";
const SUBJ = Deno.env.get("VAPID_SUBJECT") ?? "mailto:admin@gauchoai.app";
const ADMINS = (Deno.env.get("ADMIN_EMAILS") ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
if (PUB && PRIV) webpush.setVapidDetails(SUBJ, PUB, PRIV);

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...cors, "content-type": "application/json" } });

type Fn = (w: string, n: number) => string;
const TXT: Record<string, Record<string, Fn>> = {
  es: {
    iatf: (w, n) => `${w} cargó la IATF: ${n} ${n === 1 ? "animal" : "animales"}`,
    tacto: (w, n) => `${w} cargó el tacto: ${n} ${n === 1 ? "vaca actualizada" : "vacas actualizadas"}`,
    rain: (w, n) => `${w} registró ${n} mm de lluvia`,
    pes: (w, n) => `${w} cargó una pesada: ${n} ${n === 1 ? "animal" : "animales"}`,
  },
  en: {
    iatf: (w, n) => `${w} uploaded the FTAI: ${n} ${n === 1 ? "animal" : "animals"}`,
    tacto: (w, n) => `${w} uploaded the preg check: ${n} ${n === 1 ? "cow" : "cows"} updated`,
    rain: (w, n) => `${w} logged ${n} mm of rain`,
    pes: (w, n) => `${w} uploaded a weighing: ${n} ${n === 1 ? "animal" : "animals"}`,
  },
  pt: {
    iatf: (w, n) => `${w} carregou a IATF: ${n} ${n === 1 ? "animal" : "animais"}`,
    tacto: (w, n) => `${w} carregou o diagnóstico: ${n} ${n === 1 ? "vaca atualizada" : "vacas atualizadas"}`,
    rain: (w, n) => `${w} registrou ${n} mm de chuva`,
    pes: (w, n) => `${w} carregou uma pesagem: ${n} ${n === 1 ? "animal" : "animais"}`,
  },
};
const clip = (s: unknown, n: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

type Sub = { endpoint: string; p256dh: string; auth: string; lang: string };
// deno-lint-ignore no-explicit-any
async function sendAll(admin: any, subs: Sub[], payload: (s: Sub) => object) {
  let ok = 0;
  const dead: string[] = [];
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(payload(s)), { TTL: 60 * 60 * 24 });
      ok++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) dead.push(s.endpoint); // el celular ya no acepta: se borra
    }
  }));
  if (dead.length) await admin.from("push_subs").delete().in("endpoint", dead);
  return ok;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "método" }, 405);

  // Solo usuarios con sesión iniciada.
  const url = Deno.env.get("SUPABASE_URL")!;
  const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: u } = await userClient.auth.getUser();
  if (!u?.user) return json({ error: "Iniciá sesión" }, 401);

  // deno-lint-ignore no-explicit-any
  let body: any;
  try { body = await req.json(); } catch { return json({ error: "bad json" }, 400); }

  if (body.action === "key") return json({ publicKey: PUB });
  if (!PUB || !PRIV) return json({ error: "Faltan las claves VAPID" }, 500);
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  // Aviso al equipo de un establecimiento.
  if (body.action === "event") {
    const code = clip(body.est_code, 12), type = String(body.type);
    if (!TXT.es[type] || !code) return json({ error: "datos" }, 400);
    const n = Math.max(0, Math.min(100000, Math.round(Number(body.n) || 0)));
    const nTxt = type === "rain" ? Math.round((Number(body.n) || 0) * 10) / 10 : n;

    const { data: acc } = await admin.from("accesos").select("user_id").eq("est_code", code);
    const ids = (acc ?? []).map((a: { user_id: string }) => a.user_id);
    if (!ids.includes(u.user.id)) return json({ error: "No sos parte de ese establecimiento" }, 403);
    const otros = ids.filter((id: string) => id !== u.user.id);
    if (!otros.length) return json({ sent: 0 });

    const { data: e } = await admin.from("establecimientos").select("data").eq("code", code).maybeSingle();
    const members = (e?.data?.members ?? []) as { uid?: string; name?: string }[];
    const who = clip(members.find((m) => m.uid === u.user.id)?.name, 40) || (u.user.email ?? "").split("@")[0] || "Alguien";
    const estName = clip(e?.data?.name, 60) || "GauchoAI";
    const round = clip(body.round, 80);

    const { data: subs } = await admin.from("push_subs").select("endpoint,p256dh,auth,lang").in("user_id", otros);
    const sent = await sendAll(admin, subs ?? [], (s) => {
      const L = TXT[s.lang] ?? TXT.es;
      return { title: estName, body: L[type](who, nTxt) + (round ? ` · ${round}` : ""), url: "./#avisos", tag: `${code}-${type}` };
    });
    return json({ sent });
  }

  // Novedad para todos (GauchoAI, Livestock, SENASA). Solo administradores.
  if (body.action === "news") {
    if (!ADMINS.includes((u.user.email ?? "").toLowerCase())) return json({ error: "Solo administradores" }, 403);
    const title = clip(body.title, 80), text = clip(body.body, 300);
    if (!title) return json({ error: "Falta el título" }, 400);
    const { data: subs } = await admin.from("push_subs").select("endpoint,p256dh,auth,lang").limit(5000);
    const sent = await sendAll(admin, subs ?? [], () => ({ title, body: text, url: "./#avisos", tag: "novedades" }));
    return json({ sent });
  }

  return json({ error: "acción desconocida" }, 400);
});

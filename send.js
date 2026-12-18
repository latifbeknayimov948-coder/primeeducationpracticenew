import { readFileSync, readdirSync } from "node:fs";
export const config = { path: "/send/*" };

const DIR = new URL("./data/", import.meta.url);
const DAYS = Object.fromEntries(readdirSync(DIR).filter((f) => /^day\d+\.json$/.test(f)).map((f) => [+f.match(/\d+/)[0], JSON.parse(readFileSync(new URL(f, DIR), "utf8"))]));
const norm = (v) => { let s = String(v ?? "").trim().toLowerCase().replace(/[£$]/g, "").replace(/[–—-]/g, " ").replace(/,/g, "").replace(/\s+/g, " ").replace(/^the\s+/, ""); return /^-?\d+(?:[.:]\d+)?$/.test(s) ? s.replace(":", ".") : s; };
const variants = (c) => (Array.isArray(c) ? c : [c]).map(norm);
function score(section, day, answers) {
  const { key, multi } = DAYS[day][section]; let n = 0; const A = answers || {};
  for (const q of Object.keys(key)) {
    const c = key[q];
    if (c && c.pair) { const u = Array.isArray(A[q]) ? A[q] : []; if (c.pair.every((o, i) => variants(o).includes(norm(u[i])))) n++; continue; }
    const g = multi.find((x) => x.includes(+q));
    if (g) {
      const u = norm(A[q]); if (!u) continue;
      if (g.map((x) => norm(A[x])).filter(Boolean).filter((v) => v === u).length > 1) continue;
      if (g.flatMap((x) => variants(key[x])).includes(u)) n++;
    } else if (variants(c).includes(norm(A[q]))) n++;
  }
  return n;
}
async function tg(text) {
  const token = process.env.TELEGRAM_BOT_TOKEN, chat = process.env.ADMIN_CHAT_ID;
  if (!token) return { ok: false, description: "Netlify'da TELEGRAM_BOT_TOKEN yo'q" };
  if (!chat) return { ok: false, description: "Netlify'da ADMIN_CHAT_ID yo'q" };
  let last = { ok: true };
  for (let i = 0; i < text.length; i += 3900) {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: chat, text: text.slice(i, i + 3900) }) });
    last = await r.json().catch(() => ({ ok: false, description: "Telegram javobi o'qilmadi" }));
    if (!last.ok) return last;
  }
  return last;
}
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });
const words = (t) => (String(t || "").trim().match(/\S+/g) || []).length;

export default async (req) => {
  const route = new URL(req.url).pathname.replace(/^\/send\//, "");
  try {
    if (route === "test") {
      const r = await tg("✅ PRIME EDUCATION: bot saytga muvaffaqiyatli ulandi.");
      return json({ ok: r.ok, natija: r.ok ? "Xabar Telegram'ga yuborildi. Botni tekshiring." : "Xato: " + (r.description || "noma'lum") });
    }
    if (req.method !== "POST") return json({ error: "POST kerak" }, 405);
    const raw = await req.text(); if (raw.length > 400000) return json({ error: "Juda katta" }, 413);
    const b = JSON.parse(raw); const day = +b.day;
    if (!DAYS[day]) return json({ error: "Bu Practice Day topilmadi" }, 404);

    if (route === "score") {
      if (!["listening", "reading"].includes(b.section)) return json({ error: "Noto'g'ri bo'lim" }, 400);
      return json({ score: score(b.section, day, b.answers), key: DAYS[day][b.section].key });
    }
    if (route === "result") {
      const name = String(b.name || "").replace(/\s+/g, " ").trim().slice(0, 80); if (name.length < 2) return json({ error: "Ism kerak" }, 400);
      const a = b.answers || {}; const L = score("listening", day, a.listening), R = score("reading", day, a.reading);
      const w = a.writing || {}, w1 = String(w[1] || "").slice(0, 20000), w2 = String(w[2] || "").slice(0, 20000);
      const when = new Date().toLocaleString("uz-UZ", { timeZone: "Asia/Tashkent" });
      const head = `📘 PRIME EDUCATION — Practice Day ${day}\n👤 ${name}\n🎧 Listening: ${L}/40\n📖 Reading: ${R}/40\n✍️ Writing: Task 1 — ${words(w1)} so'z, Task 2 — ${words(w2)} so'z\n🕒 ${when}`;
      const r = await tg(`${head}\n\n━━ WRITING TASK 1 ━━\n${w1 || "(bo'sh)"}\n\n━━ WRITING TASK 2 ━━\n${w2 || "(bo'sh)"}`);
      return json({ ok: true, sent: !!r.ok, listening: L, reading: R, error: r.ok ? undefined : r.description });
    }
    return json({ error: "Not found" }, 404);
  } catch (e) { console.error(e); return json({ error: "Server xatosi" }, 500); }
};

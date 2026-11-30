// خروجی آخرین داده‌ی همگام‌شده برای نسخه‌ی دوم در Cloudflare. فقط Worker پشتیبان توکن آن را دارد؛ اینجا فقط هش توکن است.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { pipe, sealSnapshot } from "./seal.js";

const TOKEN_SHA256 = "708673800795646507d06c9b628bba9a865ae0b35c584a3ff2de27e9739b32ee";
const MAX_OWNERS = 3; // shortcut: سقف حساب‌ها برای جا شدن در KV رایگان؛ اگر کاربران بیشتر شدند فهرست مجاز لازم است
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const sha256 = async (text: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, "0")).join("");

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (await sha256(req.headers.get("x-ay-offsite-token") || "") !== TOKEN_SHA256) return json({ error: "Unauthorized" }, 401);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
  const owner = new URL(req.url).searchParams.get("owner");

  const { data: rows, error } = await admin.from("anbaryar_backup_files")
    .select("owner_id, object_path, created_at").eq("is_sync_state", true).order("created_at", { ascending: false });
  if (error) return json({ error: "Could not read sync state" }, 500);

  if (!owner) {
    const owners: { id: string; since: string }[] = [];
    for (const row of rows || []) {
      const { data, error: userError } = await admin.auth.admin.getUserById(row.owner_id);
      if (userError) return json({ error: "Could not read user" }, 500);
      if (data.user && !data.user.is_anonymous) owners.push({ id: row.owner_id, since: data.user.created_at });
    }
    owners.sort((a, b) => a.since.localeCompare(b.since));
    return json({ owners: owners.slice(0, MAX_OWNERS).map((o) => o.id) });
  }

  const row = (rows || []).find((r) => r.owner_id === owner);
  if (!row) return json({ error: "Not found" }, 404);
  const { data: file, error: fileError } = await admin.storage.from("anbaryar-backups").download(row.object_path);
  if (fileError || !file) return json({ error: "Could not download" }, 500);
  const snapshot = JSON.parse(await new Response(file.stream().pipeThrough(new DecompressionStream("gzip"))).text());
  const d = snapshot?.data;
  if (snapshot?.format === "ANBARYAR_FULL_BACKUP" && !(d && Array.isArray(d.items) && Object.values(d).some((v) => Array.isArray(v) && v.length))) {
    return json({ error: "Snapshot is empty" }, 422);
  }
  const out = await sealSnapshot(snapshot);
  const body = await pipe(new TextEncoder().encode(JSON.stringify(out)), new CompressionStream("gzip"));
  return new Response(body, { headers: {
    "Content-Type": "application/gzip", "Cache-Control": "no-store",
    "X-AY-Locked": out.format === "ANBARYAR_LOCKED" ? "1" : "0", "X-AY-Data-At": row.created_at,
  } });
});

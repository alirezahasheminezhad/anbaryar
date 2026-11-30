// همان قالب ANBARYAR_LOCKED که در src/app/32-backup-lock.jsx باز می‌شود؛ فقط کلید عمومی لازم دارد (رمز کاربر هرگز به سرور نمی‌رسد).
const toB64 = (buf) => {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const pipe = async (bytes, transform) =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(transform)).arrayBuffer());

// اگر قفل نباشد همان داده برمی‌گردد؛ اگر باشد و قفل‌کردن شکست بخورد خطا می‌دهد (هرگز نسخه‌ی بدون رمز برنمی‌گرداند).
export async function sealSnapshot(snapshot) {
  const lock = snapshot?.settings?.backupLock;
  if (!lock || snapshot.format !== "ANBARYAR_FULL_BACKUP") return snapshot;
  const publicKey = await crypto.subtle.importKey("spki", fromB64(lock.publicKey), { name: "RSA-OAEP", hash: "SHA-256" }, false, ["encrypt"]);
  const rawKey = crypto.getRandomValues(new Uint8Array(32));
  const dataKey = await crypto.subtle.importKey("raw", rawKey, "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = await pipe(new TextEncoder().encode(JSON.stringify(snapshot)), new CompressionStream("gzip"));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, dataKey, bytes);
  return {
    format: "ANBARYAR_LOCKED", v: 1, appBuild: String(snapshot.appBuild || "") + " locked", schemaVersion: snapshot.schemaVersion, date: snapshot.date,
    lock: { salt: lock.salt, iv: lock.iv, privateKey: lock.privateKey },
    key: toB64(await crypto.subtle.encrypt({ name: "RSA-OAEP" }, publicKey, rawKey)), gz: true, iv: toB64(iv), data: toB64(data),
  };
}

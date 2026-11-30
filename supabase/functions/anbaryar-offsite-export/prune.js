// پاک‌سازی بر اساس فضا: از ۸۵٪ سقف، قدیمی‌ترین نسخه‌ها کم‌کم (هر بار حداکثر ۵ تا) پاک می‌شوند تا زیر ۸۰٪.
// رکورد همگام‌سازی و ۵ نسخه‌ی تازه‌ی هر حساب هیچ‌وقت پاک نمی‌شوند. ورودی باید از جدید به قدیم مرتب باشد.
export const LIMIT = 1024 ** 3; // سقف رایگان Storage در Supabase
export function spaceSurplus(newestFirst, limit = LIMIT, keep = 5, max = 5) {
  let used = newestFirst.reduce((sum, f) => sum + Number(f.size_bytes), 0);
  if (used < limit * 0.85) return [];
  const seen = {};
  const old = newestFirst.filter((f) => !f.is_sync_state && (seen[f.owner_id] = (seen[f.owner_id] || 0) + 1) > keep).reverse();
  const out = [];
  for (const f of old) {
    if (out.length >= max || used <= limit * 0.8) break;
    out.push(f); used -= Number(f.size_bytes);
  }
  return out;
}

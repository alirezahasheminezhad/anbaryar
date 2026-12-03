// کتابخانه‌ها و فونت از node_modules داخل www کپی می‌شوند تا اپ هیچ وابستگی به CDN نداشته باشد.
import { cpSync, mkdirSync } from 'node:fs';
mkdirSync('www/vendor', { recursive: true });
mkdirSync('www/fonts', { recursive: true });
cpSync('node_modules/@supabase/supabase-js/dist/umd/supabase.js', 'www/vendor/supabase.js');
for (const w of ['Regular', 'Medium', 'SemiBold', 'Bold']) {
  cpSync(`node_modules/vazirmatn/fonts/webfonts/Vazirmatn-${w}.woff2`, `www/fonts/Vazirmatn-${w}.woff2`);
}
console.log('www ready');

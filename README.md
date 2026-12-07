# MARQ Atlas — Vercel

Bu loyiha avtomobil katalogini, taqqoslashni va email kodi orqali kirishni o‘z ichiga oladi.

## Vercel’ga joylash

1. Papkadagi fayllarni yangi GitHub repozitoriyga yuklang. Repoda `vercel.json` va `package.json` yuqorida, ichki papkaga o‘ralmagan holda tursin.
2. Vercel → New Project orqali repozitoriyni import qiling. Sozlamalarni `vercel.json` beradi.
3. Supabase loyihasida `database/001_marq.sql` faylini SQL Editor orqali ishga tushiring.
4. Supabase Authentication sozlamasida email orqali kirishni yoqing va kirish xati shabloniga bir martalik kod uchun `{{ .Token }}` qo‘ying. Ommaviy email yetkazish uchun Supabase shaxsiy SMTP sozlamasidan foydalaning.
5. Vercel loyihasining Environment Variables bo‘limiga `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` va `DATABASE_URL` qo‘shing. `DATABASE_URL` uchun Supabase server-side transaction pooler URL ishlatiladi. Qiymatlarni GitHub’ga yuklamang.
6. Deploy qiling. Keyin katalog, ro‘yxatdan o‘tish, kirish va sevimlilarga saqlashni sinang.

Katalogda namunaviy ma’lumotlar ishlatiladi. Ilgari boshqa hostingda yaratilgan hisoblar va sevimlilar ushbu paketga ko‘chirilmagan.

Mahalliy build: `npm ci` va `npm run build:vercel`.

# Changelog Detail — Hotfix Produksi: Supabase PostgreSQL, Autentikasi & Isolasi Mode Demo (8 Desember 2026)

- **Tanggal:** 8 Desember 2026
- **Sistem:** FoCient (Focus & Efficient)
- **Lingkup:** Database Pooler & Sinkronisasi Skema Supabase, Hardening Rute Autentikasi & OAuth Callback, Isolasi Penuh Mode Demo/Guest
- **Laporan Audit Terkait:** [`../audits/2026-12-08-production-hotfix-audit.md`](../audits/2026-12-08-production-hotfix-audit.md)

---

## 1. Ringkasan Insiden Produksi yang Diselesaikan

1. **Error PostgreSQL di Supabase (Prisma `P2022` & PgBouncer `42P05`):**
   - Kolom pasca-inisialisasi (`users.weekStartDay`, `notification_preferences.quietHourEnabled`, `tasks.isRecurring`, dll.) belum otomatis disinkronkan saat deploy Vercel, menyebabkan setiap query Prisma pada `users` gagal.
   - Koneksi ke Supabase Transaction Pooler (`pooler.supabase.com:6543`) tanpa `pgbouncer=true` menimbulkan error `42P05: prepared statement "s0" already exists`.
2. **Kegagalan Autentikasi (Google OAuth & Email/Kata Sandi):**
   - Timeout DB terlalu pendek (`4000ms`) saat cold start Supabase, kegagalan DB pada `login`/`google` menyamar sebagai `401`, dan `createSession()` tetap menerbitkan cookie yatim saat penyimpanan sesi PostgreSQL gagal.
   - Callback Google OAuth (`/auth/callback`) mengeksekusi ulang PKCE `exchangeCodeForSession(code)` saat state `lang` berubah serta mengecek `getSession()` sebelum `?code=` baru ditukar.
3. **Kebocoran Akun Google ke Mode Demo:**
   - `loginAsGuest()` tidak mencabut cookie `HttpOnly` (`focient_token`) ataupun sesi Supabase OAuth yang tersisa dan memanggil endpoint 404 `/api/auth/demo`. Akibatnya, `GET /api/auth/me` menimpa Mode Demo dengan profil akun Google sebelumnya dan mutasi demo terkirim ke akun asli.

---

## 2. Rincian Perubahan per Area

### A. Database Supabase & Sinkronisasi Skema Idempoten
- **`packages/database/src/index.ts`:**
  - Menambahkan `normalizeDatabaseUrl()` untuk menambahkan `pgbouncer=true&connection_limit=1` otomatis bagi URL Supabase Transaction Pooler (`port 6543` / `pooler.supabase.com`).
  - Menambahkan `SCHEMA_COLUMN_REQUIREMENTS`, `SCHEMA_SELF_HEAL_STATEMENTS`, dan `ensureDatabaseSchema()` yang melakukan inspeksi read-only `information_schema.columns` terlebih dahulu (mencegah `ACCESS EXCLUSIVE` lock dan kompatibel dengan role pooler non-DDL), hanya menjalankan `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` bagi kolom yang benar-benar belum ada, serta menerapkan cooldown `60s` (`SCHEMA_RETRY_COOLDOWN_MS`) untuk mencegah retry storm.
- **`scripts/ensure-db-schema.mjs` & `apps/web/package.json`:**
  - Menambahkan sinkronisasi skema idempoten saat `npm run build` di `@focient/web` dengan fallback kandidat `DIRECT_URL` → `DATABASE_URL` (aman terhadap kendala IPv6 port `5432` pada build container Vercel), bounded timeout `10s`, inspeksi read-only `information_schema.columns`, dan exit `0` yang aman saat offline.

### B. Autentikasi Server & Google OAuth Callback
- **`apps/web/src/lib/auth-server.ts`:**
  - Memanggil `ensureDatabaseSchema()` di `safePrismaQuery`, `createSession`, `verifySession`, dan `updateUserPasswordInAllStores`.
  - Menaikkan default `withDbTimeout` dari `4000ms` → `10000ms`.
  - Memastikan `createSession()` gagal cepat (*fail-fast*) di `NODE_ENV === 'production'` apabila penyimpanan sesi ke PostgreSQL gagal (tidak lagi menerbitkan cookie yatim).
- **`apps/web/src/app/api/auth/google/route.ts`, `login/route.ts`, `register/route.ts`, `verify-otp/route.ts`, `forgot-password/route.ts`, `reset-password/route.ts`, `send-otp/route.ts`:**
  - Menyelaraskan panggilan `ensureDatabaseSchema()` + `withDbTimeout(..., 10000)`.
  - Membedakan gangguan database (`503`) dari kredensial/token tidak valid (`401`) pada `/api/auth/google` dan `/api/auth/login`.
  - Menghapus sisa cast `: any` di rute `google` dan `login`.
- **`apps/web/src/app/auth/callback/page.tsx` & `apps/web/src/screens/auth/GoogleSignInButton.tsx`:**
  - Menambahkan guard `hasStartedRef`, menghapus `lang` dari dependency `useEffect`, menukar `?code=` PKCE baru terlebih dahulu sebelum fallback ke `getSession()`, serta membersihkan timer & subscription `onAuthStateChange` saat unmount.
  - Mengubah `prompt` Google OAuth dari `'consent'` menjadi `'select_account'`.

### C. Isolasi Penuh Mode Demo / Guest
- **`apps/web/src/state/focient-store.tsx`:**
  - Mengekspor helper `isGuestUser(u)`.
  - `loginAsGuest()` mencabut cookie `HttpOnly` via `POST /api/auth/logout`, memanggil `supabase.auth.signOut()`, menyapu seluruh cache `localStorage` akun sebelumnya (`focient_web_tasks_*`, `focient_notifications_*`, `focient_web_backlog_*`), menghapus panggilan 404 `/api/auth/demo`, serta mereset `notifications`, `backlogTasks`, dan `onboardingUsername`.
  - `logout()` ikut memanggil `supabase.auth.signOut()`.
  - Memblokir seluruh panggilan jaringan backend saat Mode Demo aktif: `/api/auth/me` (termasuk guard *in-flight* `.then()`), `/api/tasks`, `/api/settings` (`GET` & `PUT`), `/api/onboarding/complete`, `/api/notifications`, `/api/schedule/rebalance`, dan `EventSource('/api/realtime')`.
- **`apps/web/src/screens/settings/SettingsScreen.tsx`:**
  - Menjaga mutasi kategori (`POST/DELETE /api/categories`) agar hanya berjalan lokal saat Mode Demo.

### D. Pengujian Regresi
- **`apps/web/test/api-routes-runtime.test.ts`:**
  - Menambahkan uji unit/regresi untuk normalisasi URL PgBouncer, daftar DDL self-heal, inspeksi read-only `information_schema.columns` + cooldown, isolasi `isGuestUser()`, pembersihan sesi Google di `loginAsGuest()`/`logout()`, guard SSE `/api/realtime`, serta urutan PKCE `exchangeCodeForSession(code)` & `hasStartedRef` di `/auth/callback`.

---

## 3. Daftar Berkas Terdampak (16 Berkas Kode + Dokumentasi)
- **Baru:** `scripts/ensure-db-schema.mjs`, `docs/changelogs/2026-12-08-production-auth-supabase-demo-hotfix.md`, `docs/audits/2026-12-08-production-hotfix-audit.md`
- **Dimodifikasi:** `packages/database/src/index.ts`, `apps/web/package.json`, `apps/web/src/lib/auth-server.ts`, `apps/web/src/app/api/auth/google/route.ts`, `apps/web/src/app/api/auth/login/route.ts`, `apps/web/src/app/api/auth/register/route.ts`, `apps/web/src/app/api/auth/verify-otp/route.ts`, `apps/web/src/app/api/auth/forgot-password/route.ts`, `apps/web/src/app/api/auth/reset-password/route.ts`, `apps/web/src/app/api/auth/send-otp/route.ts`, `apps/web/src/app/auth/callback/page.tsx`, `apps/web/src/screens/auth/GoogleSignInButton.tsx`, `apps/web/src/screens/settings/SettingsScreen.tsx`, `apps/web/src/state/focient-store.tsx`, `apps/web/test/api-routes-runtime.test.ts`, `CHANGELOG.md`, `docs/changelogs/README.md`, `docs/audits/README.md`

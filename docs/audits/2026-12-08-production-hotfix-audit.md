# Laporan Audit Pra-Commit — Hotfix Produksi Supabase, Autentikasi & Isolasi Mode Demo

- **Tanggal Audit:** 8 Desember 2026
- **Sistem:** FoCient (Focus & Efficient)
- **Basis Perbandingan:** Commit `b53f157` (`main`/`staging`) → Working Tree Hotfix Produksi
- **Changelog Terkait:** [`../changelogs/2026-12-08-production-auth-supabase-demo-hotfix.md`](../changelogs/2026-12-08-production-auth-supabase-demo-hotfix.md)

---

## 1. Ringkasan Eksekutif

Audit menyeluruh dilakukan terhadap seluruh berkas yang diubah dan seluruh rute API/frontend yang berinteraksi dengan **Supabase PostgreSQL**, **Google OAuth / Credentials Auth**, serta **Mode Demo/Guest** sebelum commit dilakukan.

Selama audit pra-commit, ditemukan **4 celah teknis penting** pada rancangan hotfix awal dan **seluruhnya langsung diremediasi** pada sesi yang sama:

| ID | Severitas | Temuan Audit Pra-Commit | Remediasi yang Diterapkan | Status |
| :--- | :---: | :--- | :--- | :---: |
| **HF-01** | **Tinggi** | `ensureDatabaseSchema()` menjalankan 7 `ALTER TABLE` langsung di setiap cold start (memicu `ACCESS EXCLUSIVE` table lock meski kolom sudah ada) dan memicu *retry storm* pada setiap request bila role pooler tidak memiliki izin DDL | Menambahkan 1 query read-only `information_schema.columns` sebelum DDL (0 lock & lolos pada role non-DDL saat skema sehat), hanya mengeksekusi DDL untuk kolom yang hilang, plus cooldown `60s` (`SCHEMA_RETRY_COOLDOWN_MS`) | **Ditutup** |
| **HF-02** | **Tinggi** | `scripts/ensure-db-schema.mjs` hanya mencoba `DIRECT_URL` tanpa fallback ke `DATABASE_URL` dan tanpa timeout — berisiko gagal/hang di build container Vercel (IPv4-only vs Supabase direct port `5432` IPv6-only) | Menambahkan fallback berurutan `DIRECT_URL` → `DATABASE_URL`, bounded timeout `10s`, inspeksi read-only `information_schema.columns`, dan isolasi `try/catch` per statement | **Ditutup** |
| **HF-03** | **Tinggi** | `/auth/callback` mengecek `supabase.auth.getSession()` sebelum menukar `?code=` PKCE baru — berisiko membajak callback dengan sesi Google lama di `localStorage`; timer `4s` & listener `onAuthStateChange` tidak di-cleanup saat unmount | Memprioritaskan `exchangeCodeForSession(code)` saat `?code=` hadir sebelum fallback ke `getSession()`, serta menambahkan cleanup `clearTimeout` & `unsubscribe` di `useEffect` | **Ditutup** |
| **HF-04** | **Sedang** | Celah isolasi Mode Demo & paritas rute auth tersisa: `EventSource('/api/realtime')` tetap dibuka di Mode Demo/Landing (loop 401), 3 panggilan `POST /api/schedule/rebalance` belum di-guard `isGuestUser()`, serta `forgot-password`, `reset-password`, `send-otp`, & `updateUserPasswordInAllStores` masih memakai timeout `4000ms` tanpa `ensureDatabaseSchema()` | Menambahkan guard `isGuestUser()` + `credentials: 'include'` pada `PUT /api/settings`, SSE `/api/realtime`, dan seluruh panggilan `/api/schedule/rebalance`; menyelaraskan `ensureDatabaseSchema()` + timeout `10000ms` di seluruh rute auth | **Ditutup** |

---

## 2. Evaluasi 7 Kriteria Kualitas Kode (Hotfix Scope)

| Kriteria | Skor | Catatan Audit |
| :--- | :---: | :--- |
| **1. Readability** | **4.6 / 5** | Kontrak `SchemaColumnRequirement`, helper `isGuestUser()`, dan pembedaan error DB (`503`) vs auth (`401`) terdokumentasi jelas; komentar usang `4000ms`/`5000ms` di `auth-server.ts` sudah diselaraskan ke `10000ms`. |
| **2. Maintainability** | **4.5 / 5** | Sumber tunggal definisi kolom self-heal di `packages/database/src/index.ts`; perilaku timeout & schema-check kini konsisten di 100% rute `/api/auth/*`. |
| **3. Reliability** | **4.6 / 5** | Anti-lock `information_schema.columns`, cooldown anti retry-storm, fallback IPv4 pooler saat build, fail-fast `createSession()` di production, dan PKCE exchange bebas race-condition. |
| **4. Security** | **4.7 / 5** | Isolasi 100% sesi Demo (mencabut cookie `HttpOnly` + `supabase.auth.signOut()` + sapu `localStorage`), tidak ada kebocoran token/cookie yatim, `credentials: 'include'` konsisten, dan `POST /api/auth/google` tetap ketat memverifikasi token di server. |
| **5. Testability** | **4.5 / 5** | Regresi spesifik telah dikunci di `apps/web/test/api-routes-runtime.test.ts` mencakup PgBouncer, self-heal read-only check, cooldown, isolasi guest/SSE, dan urutan PKCE callback. |
| **6. Efficiency** | **4.6 / 5** | Cold-start schema check hanya 1 query read-only (`information_schema.columns`) tanpa table lock; Mode Demo & halaman publik tidak lagi membuka koneksi SSE `/api/realtime` yang sia-sia. |
| **7. Modularity** | **4.4 / 5** | Normalisasi pooler & self-heal terenkapsulasi di `@focient/database`; guard guest terpusat pada `isGuestUser()`. *(Catatan backlog non-blokir: `focient-store.tsx` masih besar ~4.500 LOC dan dijadwalkan untuk dekomposisi lanjutan).* |

**Rata-Rata Skor Hotfix:** **4.56 / 5** — **Layak Commit & Deploy (Go)**.

---

## 3. Verifikasi & Risiko Operasional Tersisa

### Risiko Non-Kode (Lingkungan Vercel & Supabase) yang Perlu Dipastikan Saat Deploy
1. **Izin DDL Role Pooler Supabase:** Bila kolom baru belum ada di Supabase *dan* role `DATABASE_URL` pooler dibatasi tidak boleh menjalankan `ALTER TABLE`, jalankan 7 baris SQL idempoten (`ADD COLUMN IF NOT EXISTS`) satu kali melalui **Supabase Dashboard → SQL Editor**. Setelah kolom ada, inspeksi read-only `information_schema.columns` di runtime akan langsung menandai skema siap tanpa memerlukan izin DDL.
2. **Konfigurasi Redirect URL Supabase Auth:** Pastikan domain production (`https://<domain-vercel>/auth/callback`) dan staging terdaftar di **Supabase Dashboard → Authentication → URL Configuration → Redirect URLs**.
3. **Environment Variables Vercel:** Pastikan `DATABASE_URL` (Transaction Pooler port `6543`), `DIRECT_URL` (Direct port `5432`), `NEXT_PUBLIC_SUPABASE_URL`, dan `NEXT_PUBLIC_SUPABASE_ANON_KEY` konsisten mengarah ke project Supabase yang sama.

# Audit Komprehensif 12 Domain — FoCient (Focus & Efficient)

**Tanggal Audit:** 7 Desember 2026  
**Cakupan:** Seluruh monorepo (`apps/web`, `apps/server`, `apps/mobile`, `packages/database`, `packages/contracts`, `packages/ui-tokens`, `.github/workflows`, `docs/`)  
**Basis Audit:** Inspeksi langsung kode sumber terkini, skema Prisma, migrasi, konfigurasi keamanan, test suite, dan dokumentasi (pasca hardening web 4 Des 2026 & reorganisasi dokumentasi 7 Des 2026).

---

## Ringkasan Eksekutif & Matriks Skor 12 Domain

| No | Domain Audit | Skor | Status Kesiapan | Sorotan Temuan Paling Penting |
| :---: | :--- | :---: | :--- | :--- |
| 1 | **Authentication** | **3.5 / 5** | Perlu Perbaikan P0 di Server | Web sudah sangat keras (`48290b3`), **namun `apps/server` masih punya bypass Google OAuth (`auth.service.ts:239-252`), bug `verifyResetOtp` double-consume, dan ketidakcocokan hash Web PBKDF2 vs Server bcrypt** |
| 2 | **Authorization** | **4.0 / 5** | Baik (Ada Celah Minor) | Isolasi `userId` sangat baik di CRUD utama; masih ada potensi cross-user `categoryId` pada `POST /api/tasks` web & belum ada validasi Zod pada `PATCH /api/auth/profile` server |
| 3 | **Data Protection** | **3.5 / 5** | Perlu Perhatian | Cookie `HttpOnly`/`Secure`, OWASP PBKDF2 210k, penghapusan `.env` dari Git & `VAPID_PRIVATE_KEY` sudah bagus; **masih perlu rotasi secret lama di riwayat Git, redaksi log OTP sandbox di `email-service.ts`, dan pembersihan fallback local DB/memory di production** |
| 4 | **Business Logic** | **3.5 / 5** | Baik (Ada Inkonsistensi Lintas App) | 5 algoritma inti sangat solid di web & server; ditemukan ketidaksesuaian default `startHourDisplay = '10:00 AM'` & tidak adanya enforcement kuota Top-3 di `POST /api/tasks` web, serta duplikasi logika penjadwalan web vs server |
| 5 | **Database Integrity** | **3.5 / 5** | Perlu Migrasi Kolom | Skema 13 tabel + 5 migrasi + cascade delete rapi; **`weekStartDay` & `quietHourEnabled` belum ada di `schema.prisma`** (hilang di production!), `POST /api/tasks` web tidak mengisi `scheduledStart`/`targetDate`, dan kolom `recurrenceDays` bertipe `String?` vs array di mobile |
| 6 | **State Management** | **3.0 / 5** | Risiko Maintainability | Fitur kaya & optimistik; namun `focient-store.tsx` berupa **monolit 4.998 baris** dalam 1 React Context (risiko *over-rendering* tinggi), dan cache mobile `focient_repository.dart:66-72` gagal mengosongkan cache saat seluruh tugas dihapus di server |
| 7 | **API Integration** | **3.0 / 5** | Perlu Penyelarasan | Kontrak Express + OpenAPI rapi; **namun `apps/web/src/lib/api-client.ts` masih membaca `localStorage.getItem('focient_token')`** (tidak cocok dengan cookie `HttpOnly`), dan Flutter `TaskDtoMapper` tidak cocok tipe pada `recurrenceDays` (String vs List) serta menjatuhkan status `NEEDS_ADJUSTMENT` |
| 8 | **Error Handling** | **3.0 / 5** | Cukup (Ada Silent Failure) | Express punya `errorHandler` terpusat yang bersih; **namun `apps/web/src/app/` belum memiliki `error.tsx` / `global-error.tsx`**, dan `GET/POST /api/tasks` web menelan error DB secara diam-diam (`return []` status `200` / `201`) |
| 9 | **Architecture** | **3.0 / 5** | Dual-Backend Drift | Monorepo Turbo & paket bersama sangat baik; **risiko arsitektur terbesar tetap dual-backend paralel** (`apps/web/src/app/api` vs `apps/server`) yang menyebabkan drift autentikasi, validasi, dan hash |
| 10 | **Testing** | **4.0 / 5** | Kuat (Unit & Contract) | 173 web tests + 96 server tests + 16 token tests + 90,96% line coverage engine; masih minim *real HTTP runtime test* pada Next.js Route Handlers & E2E browser Playwright, serta `npm audit` CI masih non-blocking (`\|\| true`) |
| 11 | **UI/UX** | **4.5 / 5** | Sangat Baik | Calm UI, WCAG 2.1 AAA, *Zero-Neon Dark Mode* + tab *Referensi Tampilan*, `InfoTooltip` portal anti-terpotong, UX writing dwibahasa murni, dan kontrol simpan eksplisit; `SettingsScreen.tsx` (2.020 baris) perlu dipecah per tab |
| 12 | **Dokumentasi** | **4.5 / 5** | Sangat Baik | Baru direorganisasi total (`CHANGELOG.md`, `docs/README.md`, spesifikasi sistem, 6 ADR, OpenAPI, runbook, audit) dengan 56/56 tautan valid; perlu sinkronisasi `openapi.yaml` dengan endpoint web/terbaru |

---

## Detail Audit Per Domain

### 1. Authentication
**Yang Sudah Kuat:**
- Jalur web (`apps/web/src/app/api/auth/*`) pasca commit `48290b3` sudah memakai cookie `HttpOnly` + `SameSite=Lax` + `Secure` (production), verifikasi kriptografis Supabase/Google ID Token, CSRF `state` cookie, OTP ter-hash HMAC-SHA256 sekali pakai tanpa magic bypass, dan reset kata sandi wajib OTP.
- `apps/server` menerapkan Refresh Token Rotation (`session.service.ts`), pencabutan semua sesi saat reset kata sandi, dan validasi entropy `JWT_SECRET >= 32` karakter di production.

**Temuan Kritis & Tinggi:**
1. **[P0 — Kritis] Bypass Google OAuth di `apps/server`:** Pada `apps/server/src/modules/auth/auth.service.ts` (baris 239–252), bila `googleOidcService.verifyIdToken()` gagal atau tidak dikirim, server tetap menerima `googleUser.email` mentah dari request body — atau auto-login ke `google.member@focient.dev` — dan menerbitkan JWT sah.
2. **[P0 — Kritis] Ketidakcocokan Hash Password Lintas Backend (Web ↔ Mobile/Server):** `apps/web` menyimpan hash baru berformat `pbkdf2_sha512$210000$...`, sedangkan `apps/server/src/modules/auth/auth.service.ts:209` hanya memanggil `bcrypt.compare(...)`. Pengguna yang mendaftar lewat Web **tidak dapat masuk** lewat Express/Mobile Flutter.
3. **[P1 — Tinggi] Bug Double-Consume OTP Reset di `apps/server`:** `verifyResetOtp` (`auth.service.ts:113`) langsung mengonsumsi OTP (`usedAt = now`), sehingga panggilan berikutnya ke `resetPassword` (`auth.service.ts:128`) yang juga memanggil `verifyAndConsume` akan selalu gagal jika klien memakai alur 2 langkah.
4. **[P1 — Tinggi] User Enumeration & Overwrite Guard di `apps/server`:** `forgotPassword` (`auth.service.ts:90`) masih melempar `404 NotFoundError` untuk email tak terdaftar, `register` (`auth.service.ts:162`) hanya memeriksa `NODE_ENV !== 'production'` untuk `overwrite`, dan `POST /api/auth/demo` (`/guest`) belum memiliki rate limiter khusus atau TTL pembersihan akun tamu di PostgreSQL.

**Rekomendasi:** Hapus fallback `googleUser` & `google.member@focient.dev` di `apps/server`, samakan fungsi verifikasi hash (`bcryptjs` + `pbkdf2_sha512`) di paket bersama atau satu backend, pisahkan verifikasi `verifyResetOtp` (*peek/issue reset token*) dari konsumsi di `resetPassword`, dan terapkan respons generik anti-enumerasi pada `forgotPassword` server.

---

### 2. Authorization
**Yang Sudah Kuat:**
- Seluruh endpoint CRUD utama di Web dan Server (`/api/tasks/[id]`, `/api/categories`, `/api/notifications`, `/api/schedule/rebalance`, `/api/workload`, serta seluruh router Express) secara konsisten memverifikasi sesi dan memfilter query dengan `userId: user.id`.
- Endpoint `/api/notifications/push`, `/api/notifications/subscribe`, `/api/realtime`, dan `/api/dev/*` di web sudah terkunci ketat.

**Temuan:**
1. **[P1 — Tinggi] Cross-User Foreign Key `categoryId` pada `POST /api/tasks` (Web):** `apps/web/src/app/api/tasks/route.ts:132` menyimpan `categoryId` langsung dari `req.body` tanpa mengecek apakah kategori tersebut milik `user.id`.
2. **[P2 — Sedang] Tidak Ada Validasi Skema pada `PATCH /api/auth/profile` (Server):** `apps/server/src/modules/auth/auth.controller.ts:171` tidak memakai middleware `validateBody(...)`; meskipun `auth.service.ts:601-636` melakukan whitelist manual per field, tidak ada pembatasan rentang nilai (`dailyCapacityMinutes`, `restTimePerTask`, panjang string, format jam).
3. **[P2 — Sedang] Tidak Ada Proteksi CSRF Eksplisit (Origin/Referer Check) untuk Cookie Auth:** Cookie `focient_token` memakai `SameSite=Lax` (sudah melindungi sebagian besar serangan CSRF lintas situs modern), namun pemeriksaan header `Origin`/`Referer` pada rute mutasi (`POST`/`PUT`/`PATCH`/`DELETE`) akan memperkuat *defense-in-depth*.

**Rekomendasi:** Verifikasi kepemilikan `categoryId` (`prisma.category.findFirst({ where: { id: categoryId, userId: user.id } })`) sebelum insert task, tambahkan Zod schema pada `PATCH /api/auth/profile`, dan pertimbangkan middleware cek `Origin` pada rute mutasi berbasis cookie.

---

### 3. Data Protection
**Yang Sudah Kuat:**
- `.env`, `packages/database/.env`, dan `.focient_local_auth_db.json` sudah dikeluarkan dari indeks Git dan diblokir di `.gitignore`.
- Token sesi hanya disimpan sebagai SHA-256 hash di DB; `VAPID_PRIVATE_KEY` tidak lagi hardcoded; password hashing web memakai OWASP PBKDF2-SHA512 210k iterasi + random salt; header keamanan (`CSP`, `HSTS`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`) aktif di `next.config.mjs`.

**Temuan:**
1. **[P0 — Operasional] Secret Lama Masih Ada di Riwayat Commit Git:** `git rm --cached` menghentikan pelacakan ke depan, namun nilai `.env` lama masih tersimpan di commit sebelumnya. **Seluruh kredensial DB, API key, dan VAPID lama wajib dirotasi** (dan opsional lakukan *git history scrub* bila repo bersifat publik/semi-publik).
2. **[P1 — Tinggi] Kebocoran Kode OTP di Console Log Web Email Service:** `apps/web/src/lib/email-service.ts` masih dapat mencetak kode OTP ke `console.log` saat provider email tidak terkonfigurasi. Di production, kegagalan provider email harus *fail-closed* tanpa mencetak kode OTP ke log.
3. **[P2 — Sedang] Kebijakan CSP `script-src 'unsafe-inline'`:** Di `apps/web/next.config.mjs`, `'unsafe-inline'` dipakai untuk mendukung skrip anti-FOUC inline di `layout.tsx`. Untuk standar ketat, dapat ditingkatkan memakai CSP *nonce* atau hash SHA-256 spesifik skrip tersebut.
4. **[P2 — Sedang] Data Tugas di `localStorage` Browser:** `focient-store.tsx` masih menyimpan daftar tugas di `localStorage` (`focient_web_tasks_<userId>`) sebagai cache offline; pada perangkat publik/bersama, pastikan seluruh cache `focient_web_tasks_*` dibersihkan penuh saat `logout()`.

---

### 4. Business Logic
**Yang Sudah Kuat:**
- 4 algoritma inti server (`WorkloadEngine`, `SilentPlacementEngine`, `AdaptiveRescheduleEngine`, `Top3PrioritiesEngine`) teruji dengan cakupan **90,96% line coverage**.
- Mesin penjadwalan web (`energy-scheduler.ts`) dan resolver `top3-priority.ts` secara aktif memadukan 4 aturan (Ritme Energi, Gaya Penjadwalan, Jam Kerja, Jam Tenang) dengan filosofi *guilt-free*.

**Temuan:**
1. **[P1 — Tinggi] Celah Validasi & Default Rusak pada `POST /api/tasks` (Web):** `apps/web/src/app/api/tasks/route.ts:97` menyetel default `startHourDisplay = '10:00 AM'` (format 12-jam, bertolak belakang dengan kontrak 24-jam `HH:mm`), tidak memvalidasi rentang `durationMinutes`, dan tidak menegakkan kuota maksimal 3 tugas `TOP_3` di sisi server (berbeda dengan `apps/server/src/modules/task/task.controller.ts:123-146`).
2. **[P2 — Sedang] Duplikasi Mesin Algoritma:** Logika *Top 3* dan *Scheduling* kini hidup di dua tempat terpisah (`apps/server/src/engine/*` dan `apps/web/src/lib/*`). Penyesuaian aturan bisnis di satu sisi tidak otomatis berlaku di sisi lain (misalnya `top3-priority.ts` web sudah memperhitungkan jam puncak ritme energi, sedangkan `top3-priorities.engine.ts` server belum).
3. **[P2 — Sedang] Perbedaan Batas `workHoursLimit`:** `packages/contracts` mengizinkan `workHoursLimit` `1–16` jam (terlihat di `validation-spec.test.ts`), sementara aturan anti-burnout Settings & `PUT /api/settings` membatasi maksimal **8,0 jam (480 menit)**.

**Rekomendasi:** Pindahkan algoritma penjadwalan/prioritas murni ke paket bersama (`packages/contracts` atau paket baru `packages/scheduling-engine`), perketat validasi & kuota Top-3 pada `POST /api/tasks` web, dan samakan batas maksimum kapasitas harian di seluruh kontrak.

---

### 5. Database Integrity
**Yang Sudah Kuat:**
- Skema relasional PostgreSQL (`packages/database/schema.prisma`) terstruktur rapi (13 tabel, 8 enum), dilengkapi relasi `onDelete: Cascade` / `SetNull`, indeks komposit (`[userId, status]`, `[userId, scheduledStart]`, `[userId, targetDate]`), serta unique constraint (`@@unique([userId, date])` pada `user_capacities`).

**Temuan:**
1. **[P1 — Tinggi] Kolom `weekStartDay` dan `quietHourEnabled` Hilang dari `schema.prisma`:** `PUT /api/settings` web hanya menyimpan `weekStartDay` dan `quietHourEnabled` ke local JSON DB, **bukan ke PostgreSQL**. Di production (di mana fallback local DB dinonaktifkan), perubahan awal minggu (*Senin/Minggu*) dan sakelar *Jam Tenang* akan hilang saat pengguna memuat ulang sesi!
2. **[P1 — Tinggi] Kolom Timestamp Tidak Diisi pada `POST /api/tasks` (Web):** `apps/web/src/app/api/tasks/route.ts` hanya mengisi `dateDisplay` & `startHourDisplay` (string), membiarkan `targetDate`, `scheduledStart`, dan `scheduledEnd` bernilai `null`. Akibatnya, `orderBy: { scheduledStart: 'asc' }` pada `GET /api/tasks` dan query analitik server berbasis `targetDate`/`scheduledStart` menjadi tidak akurat untuk tugas yang dibuat lewat web.
3. **[P2 — Sedang] Redundansi Kolom Legacy pada `User` & `Task`:** Model `User` menyimpan pasangan duplikat `startWorkTime`/`workHourStart` dan `endWorkTime`/`workHourEnd`, serta `Task` menyimpan `category`/`categoryName`/`categoryId` dan `startTime`/`scheduledStart`/`startHourDisplay`. Tanpa sinkronisasi ketat di satu tempat, kolom-kolom ini mudah menyimpang (*drift*).
4. **[P2 — Sedang] Tipe `recurrenceDays` (`String?`) vs Array:** Prisma menyimpan `recurrenceDays` sebagai string JSON, tetapi tidak ada normalisasi terpusat sehingga klien web dan mobile mem-parsing-nya secara berbeda.

**Rekomendasi:** Buat migrasi Prisma untuk menambahkan `weekStartDay` (default `"monday"`) pada `User` dan `quietHourEnabled` (default `true`) pada `NotificationPreference`; isi `targetDate`, `scheduledStart`, dan `scheduledEnd` secara konsisten saat menulis tugas dari Web API; dan jadwalkan konsolidasi kolom duplikat.

---

### 6. State Management
**Yang Sudah Kuat:**
- Pembaruan optimistik membuat interaksi UI web terasa instan (0ms latency), lengkap dengan dukungan Undo pada penjadwalan ulang otomatis dan `draftContext` yang menjaga perubahan Pengaturan agar tidak hilang saat berpindah halaman.
- Mobile Flutter memakai Riverpod dengan pemisahan state per domain (`auth_state`, `task_state`, `planning_state`, `onboarding_state`, `notification_state`).

**Temuan:**
1. **[P1 — Tinggi] Monolit `focient-store.tsx` (4.998 Baris dalam 1 Context):** Seluruh state (auth, tema, bahasa, tugas, backlog, onboarding, notifikasi, modal, draft settings, navigasi) berada dalam satu `React.createContext`. Setiap perubahan kecil (mis. membuka tooltip/modal atau mengetik state global) berpotensi memicu *re-render* ke seluruh pohon komponen konsumen `useFocient()`.
2. **[P1 — Tinggi] Bug Stale Cache pada Mobile (`focient_repository.dart:66-72`):** `if (parsed.isNotEmpty)` membuat cache lokal tidak pernah dikosongkan ketika server mengembalikan daftar tugas kosong (`[]`). Tugas yang sudah dihapus dari Web akan terus muncul sebagai *ghost tasks* di Mobile.
3. **[P2 — Sedang] Penggunaan `Zustand` dan `React Query` Terpasang di `package.json` namun Belum Dimanfaatkan Penuh:** Keduanya sudah menjadi dependency di `apps/web/package.json`, sehingga pemecahan `focient-store.tsx` menjadi store modular (Auth/Theme, Tasks/Schedule, Settings, UI/Modals) bisa dilakukan tanpa menambah dependency baru.

---

### 7. API Integration
**Yang Sudah Kuat:**
- `docs/api/openapi.yaml` terdokumentasi rapi, dan `apps/server/test/dto-compatibility.test.ts` menguji kontrak serialisasi DTO server–mobile.

**Temuan:**
1. **[P1 — Tinggi] `apps/web/src/lib/api-client.ts` Tidak Kompatibel dengan Cookie `HttpOnly`:** Baris 37 masih membaca `localStorage.getItem('focient_token')` (yang kini sengaja dihapus demi keamanan XSS) dan tidak menyertakan `credentials: 'include'` untuk komunikasi lintas-origin ke Express Server (`:4000`).
2. **[P1 — Tinggi] Ketidakcocokan Kontrak DTO Flutter (`dto_mappers.dart`):**
   - Status `NEEDS_ADJUSTMENT` tidak dikenali di `TaskStatusEnum` dan diam-diam diubah menjadi `TODO`.
   - `recurrenceDays` di-cast langsung sebagai `List<dynamic>?` padahal database/API dapat mengembalikan JSON string (`"[1,2,3]"`).
   - Fallback `dateDisplay` di baris 62 masih hardcoded `'October, 3rd 2026'`.
3. **[P2 — Sedang] Offline Mutation Sync Mobile Tanpa Idempotency Key:** `focient_repository.dart` mengantrekan mutasi offline tanpa *idempotency key* atau *optimistic concurrency* (`updatedAt`), berisiko membuat tugas duplikat saat jaringan tidak stabil.

---

### 8. Error Handling
**Yang Sudah Kuat:**
- `apps/server/src/middleware/error.middleware.ts` menangani `AppError` dan error tak terduga dengan format JSON seragam dan logging terstruktur tanpa membocorkan stack trace ke klien.
- Bahasa pesan error di seluruh aplikasi sudah terverifikasi bebas kata-kata menghakimi (*guilt-free*).

**Temuan:**
1. **[P1 — Tinggi] Tidak Ada `error.tsx` dan `global-error.tsx` di Next.js App Router (`apps/web/src/app/`):** Saat ini hanya terdapat `not-found.tsx`. Jika terjadi exception runtime di salah satu halaman React, pengguna akan melihat halaman error mentah bawaan Next.js alih-alih layar pemulihan tenang (`FullViewError`).
2. **[P1 — Tinggi] Silent Error Swallowing pada Web API Routes:**
   - `GET /api/tasks` (`tasks/route.ts:59`) dan `GET /api/categories` (`categories/route.ts:56`) mengembalikan `200 OK` dengan `[]` saat terjadi exception tak terduga — membuat UI salah mengira data pengguna kosong padahal terjadi gangguan server.
   - `POST /api/tasks` (`tasks/route.ts:151`) dan `PUT/DELETE /api/tasks/[id]` menelan error PostgreSQL (`catch {}`) dan tetap mengembalikan `201`/`200` sukses meski data gagal tersimpan ke PostgreSQL di production!
3. **[P2 — Sedang] Tidak Ada Observability / Error Tracking Aktif:** Belum ada integrasi aktif (mis. Sentry / OpenTelemetry) untuk menangkap error production dari sisi web maupun server.

---

### 9. Architecture
**Yang Sudah Kuat:**
- Pemisahan monorepo Turborepo (`apps/*` + `packages/*`), DTCG design token generator lintas Web/Flutter, Docker multi-stage build, dan 6 ADR yang terdokumentasi dengan jelas.

**Temuan:**
1. **[P1 — Tinggi] Arsitektur Dual-Backend Paralel (`apps/web/src/app/api` vs `apps/server`):** Dua backend terpisah mengakses PostgreSQL langsung dengan mekanisme sesi berbeda (opaque session token cookie di Web vs JWT + Refresh Token di Express) dan algoritma hashing berbeda (PBKDF2 vs bcrypt). Ini adalah akar utama berbagai temuan drift pada domain Authentication, Business Logic, dan API Integration.
2. **[P2 — Sedang] Rate Limiter In-Memory pada Web Serverless:** `apps/web/src/lib/security.ts` menggunakan `Map` in-memory per instance. Pada deployment serverless multi-instance (Vercel), batas rate limit tidak terbagi antar instance; perlu migrasi ke Redis/Upstash untuk skala produksi.
3. **[P2 — Sedang] Redis/BullMQ Silent In-Memory Fallback di Production:** `apps/server` otomatis jatuh ke in-memory saat `REDIS_URL` tidak tersedia; di production, kegagalan Redis sebaiknya memengaruhi `/ready` atau memberi peringatan eksplisit.
4. **[P2 — Rendah] Depresiasi React 18 pada Next.js 16:** Perlu direncanakan upgrade ke React 19 sebelum Next.js 17.

---

### 10. Testing
**Yang Sudah Kuat:**
- Cakupan uji otomatis sangat baik dan cepat: **173 tes web**, **96 tes server**, **16 tes token**, **90,96% line coverage / 84,54% branch coverage** pada 4 engine inti, ditambah smoke test boot `/health` dan analisis/uji Flutter di CI.

**Temuan:**
1. **[P1 — Tinggi] Pengujian Web API Route Masih Dominan Static Source Inspection:** Banyak tes di `rework-dec2026-comprehensive.test.ts` dan `security-hardening.test.ts` membaca file via `fs.readFileSync` untuk mengecek kontrak kode, bukan mengeksekusi handler HTTP (`POST(new Request(...))`) secara end-to-end terhadap status code, cookie `Set-Cookie`, dan respons JSON nyata.
2. **[P2 — Sedang] CI Pipeline Belum Memicu Branch `staging` & `npm audit` Masih Non-Blocking:** `.github/workflows/ci.yml` hanya berjalan pada `[main, development]` (belum mencakup `staging`), dan langkah `npm audit` memakai `|| true` sehingga kerentanan dependensi `critical` tidak memblokir merge.
3. **[P2 — Sedang] Belum Ada Browser E2E Runner Nyata (Playwright):** `browser-e2e-and-a11y.test.ts` saat ini merupakan uji kontrak/unit di Node, belum menjalankan browser headless sungguhan untuk menguji interaksi klik, dark mode, tooltip portal, dan alur login/onboarding nyata.

---

### 11. UI/UX
**Yang Sudah Kuat:**
- Konsistensi visual sangat tinggi: 100% tipografi `Inter` + angka tabular `tnum`, WCAG 2.1 AAA, *Zero-Neon Dark Mode* (*Matte Architectural Slate*) lengkap dengan tab **`Referensi Tampilan`**, `InfoTooltip` portal anti-terpotong, alur simpan Pengaturan eksplisit tanpa redundansi, pemurnian UX writing dwibahasa (`id`/`en`), serta PWA installable dengan ikon presisi dan navigasi mobile yang lengkap.

**Temuan:**
1. **[P2 — Sedang] Ukuran Komponen Besar (`SettingsScreen.tsx` 2.020 Baris & `LandingPageScreen.tsx` 1.473 Baris):** Menyulitkan pemeliharaan dan review perubahan UI; sebaiknya dipecah menjadi sub-komponen per tab/seksi (mis. `ProfileTab`, `RhythmTab`, `CategoriesTab`, `NotificationsTab`, `AppearanceTab`).
2. **[P2 — Sedang] Rute Autentikasi Ganda (`/(auth)/login` & `/auth/login`, `/plan` & `/today`):** Masih terdapat dua jalur URL berbeda untuk beberapa halaman yang sama; sebaiknya ditetapkan satu URL kanonikal dan jalur lama dijadikan `redirect()` permanen.
3. **[P2 — Rendah] `html lang="en"` Statis pada `layout.tsx`:** Atribut `lang` pada tag `<html>` belum disinkronkan secara dinamis saat pengguna memilih Bahasa Indonesia (`id`), yang sedikit memengaruhi screen reader dan ejaan browser.

---

### 12. Dokumentasi
**Yang Sudah Kuat:**
- Struktur dokumentasi baru sudah sangat teratur dan portabel (`README.md`, `CHANGELOG.md`, `docs/README.md`, `docs/architecture/system-specification.md`, 6 ADR, `docs/changelogs/`, `docs/audits/`, `docs/runbooks/`), penamaan sistem sudah seragam menjadi **FoCient (Focus & Efficient)**, dan **56/56 tautan internal** terverifikasi valid.

**Temuan:**
1. **[P2 — Sedang] `docs/api/openapi.yaml` Belum Mencakup Perubahan Terbaru:** Spesifikasi OpenAPI masih mencerminkan rute awal `@focient/server` dan belum mendokumentasikan perbedaan atau kontrak rute Next.js `/api/*` (mis. `/api/settings`, `/api/schedule/rebalance`, Web Push VAPID, SSE `/api/realtime`).
2. **[P2 — Rendah] Runbook Deployment (`docs/runbooks/deployment.md`):** Perlu diperbarui agar mencantumkan daftar environment variable wajib terbaru hasil hardening (`OTP_SECRET`, `VAPID_PRIVATE_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `ENABLE_DEV_ENDPOINTS`) serta prosedur rotasi secret.

---

## Rencana Aksi Prioritas (Roadmap Perbaikan)

### Gelombang 1 — Segera (P0 / Blocking Produksi)
1. **Tutup bypass Google OAuth & kompatibilitas password hash di `apps/server/src/modules/auth/auth.service.ts`:** Hapus fallback `googleUser` & `google.member@focient.dev`, dukung verifikasi `pbkdf2_sha512` + `bcrypt`, perbaiki bug double-consume `verifyResetOtp` → `resetPassword`, dan hilangkan `404` user enumeration di `forgotPassword`.
2. **Rotasi secret operasional** (kredensial DB, API key email, JWT/OTP secret, pasangan kunci VAPID baru) di dashboard hosting.

### Gelombang 2 — Prioritas Tinggi (P1 / Stabilitas & Integritas Data)
3. **Migrasi Prisma untuk `weekStartDay` & `quietHourEnabled`** + pengisian konsisten `targetDate`/`scheduledStart`/`scheduledEnd` + validasi kepemilikan `categoryId` & kuota Top-3 pada `POST /api/tasks` web.
4. **Perbaiki Error Handling Web:** Tambahkan `apps/web/src/app/error.tsx` & `global-error.tsx`, dan hentikan *silent swallow* error PostgreSQL di production pada `/api/tasks`, `/api/tasks/[id]`, dan `/api/categories`.
5. **Perbaiki Integrasi Klien & Mobile:** Sesuaikan `apps/web/src/lib/api-client.ts` ke `credentials: 'include'`, perbaiki stale cache kosong di `focient_repository.dart`, serta tambahkan status `NEEDS_ADJUSTMENT` dan parser aman `recurrenceDays` di `dto_mappers.dart`.

### Gelombang 3 — Skala & Maintainability (P2)
6. **Konsolidasi Dual-Backend & Modularisasi:** Pecah `focient-store.tsx` (4.998 baris) dan `SettingsScreen.tsx` (2.020 baris), satukan algoritma inti di paket bersama, dan arahkan rate limiter web ke Redis/Upstash.
7. **Perkuat CI & Pengujian:** Tambahkan `staging` ke trigger `.github/workflows/ci.yml`, jadikan `npm audit --audit-level=critical` sebagai gate blocking, tambahkan uji HTTP runtime untuk Next.js Route Handlers, dan sinkronkan `openapi.yaml` + `deployment.md`.


---

## Status Remediasi Eksekusi (7 Desember 2026)

Seluruh perbaikan kode, skema basis data, klien mobile, CI/CD, dan dokumentasi dari audit 12 domain di atas telah dieksekusi dalam satu sprint remediasi (rincian teknis di [`../changelogs/2026-12-07-audit-remediation.md`](../changelogs/2026-12-07-audit-remediation.md)):

| Prioritas | Item Remediasi | Status | Berkas Utama |
| :---: | :--- | :---: | :--- |
| **P0** | Hapus fallback Google OAuth (`googleUser` & `google.member@focient.dev`) di Express Server | **Selesai** | `apps/server/src/modules/auth/auth.service.ts`, `auth.controller.ts` |
| **P0** | Kompatibilitas verifikasi hash kata sandi lintas Web (PBKDF2-SHA512 210k) ↔ Server (`bcrypt`) | **Selesai** | `apps/server/src/modules/auth/auth.service.ts` (`verifyPasswordHash`) |
| **P1** | Perbaikan bug double-consume `verifyResetOtp` → `resetPassword` (`verifyWithoutConsuming`) | **Selesai** | `apps/server/src/modules/auth/otp.repository.ts`, `auth.service.ts` |
| **P1** | Anti-user-enumeration `forgotPassword`, dual-gate `register.overwrite`, rate limiter `/register`, `/google`, `/demo`, `/guest`, `/reset-password` | **Selesai** | `apps/server/src/modules/auth/auth.service.ts`, `middleware/security.middleware.ts` |
| **P1** | Validasi Zod `UpdateProfileSchema` pada `PATCH /api/auth/profile` | **Selesai** | `packages/contracts/src/schemas.ts`, `apps/server/src/modules/auth/auth.controller.ts` |
| **P1** | Migrasi Prisma `weekStartDay` (`users`) & `quietHourEnabled` (`notification_preferences`) + sinkronisasi penuh Web & Server | **Selesai** | `packages/database/schema.prisma`, `migrations/20261207000000_add_week_start_and_quiet_hour_enabled/`, `apps/web/src/app/api/settings/route.ts`, `auth/me/route.ts` |
| **P1** | Penguatan Web `POST/PUT /api/tasks` & `/api/categories` (verifikasi kepemilikan `categoryId`, jam 24h tanpa default `'10:00 AM'`, kuota Top-3, pengisian `targetDate`/`scheduledStart`/`scheduledEnd`, stop silent error di production) | **Selesai** | `apps/web/src/app/api/tasks/route.ts`, `tasks/[id]/route.ts`, `categories/route.ts` |
| **P1** | Error Boundaries Next.js (`error.tsx` & `global-error.tsx`) | **Selesai** | `apps/web/src/app/error.tsx`, `apps/web/src/app/global-error.tsx` |
| **P1** | Redaksi OTP & fail-closed di production pada Web `email-service.ts` | **Selesai** | `apps/web/src/lib/email-service.ts` |
| **P1** | Perbaikan stale cache saat daftar tugas kosong & paritas `NEEDS_ADJUSTMENT` / `recurrenceDays` JSON-string di Flutter | **Selesai** | `apps/mobile/lib/data/focient_repository.dart`, `dto_mappers.dart`, `task_state.dart` |
| **P2** | `api-client.ts` memakai `credentials: 'include'` & berhenti membaca `localStorage.getItem('focient_token')` | **Selesai** | `apps/web/src/lib/api-client.ts` |
| **P2** | Sinkronisasi dinamis `<html lang>` (`id`/`en`) & sweep seluruh `focient_web_tasks_*` saat logout | **Selesai** | `apps/web/src/app/layout.tsx`, `apps/web/src/state/focient-store.tsx` |
| **P2** | CI trigger branch `staging` + `npm run security:scan` (`critical`) blocking + pembaruan env runbook | **Selesai** | `.github/workflows/ci.yml`, `docs/runbooks/deployment.md` |

> **Catatan Operasional (Di Luar Kode):** Rotasi kredensial historis yang pernah ter-commit sebelum `48290b3` (`DATABASE_URL`, `RESEND_API_KEY`, `VAPID_PRIVATE_KEY`, `GOOGLE_CLIENT_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`) serta pemecahan modular jangka panjang (`focient-store.tsx`, `SettingsScreen.tsx`, konsolidasi dual-backend Fase 2) tetap berada pada roadmap operasional/arsitektur berikutnya.

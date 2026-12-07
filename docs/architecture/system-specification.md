# Spesifikasi Sistem & Inventaris Lengkap FoCient

**Nama Sistem:** FoCient (Focus & Efficient)  
**Versi Monorepo:** `0.1.0`  
**Tanggal Pembaruan Dokumen:** 7 Desember 2026  
**Branch Referensi:** `main`  
**Indeks Dokumentasi:** [`docs/README.md`](../README.md) · [`CHANGELOG.md`](../../CHANGELOG.md)

---

## 1. Gambaran Umum & Filosofi Produk

**FoCient** adalah ekosistem manajemen fokus harian dan penjadwalan adaptif bebas rasa bersalah (*guilt-free productivity*) yang dirancang untuk menjaga stamina kognitif pengguna agar tidak mengalami *burnout*.

Empat pilar desain utama sistem FoCient:
1. **Top 3 Focus Isolation:** Memisahkan maksimal **3 tugas prioritas utama** setiap hari agar pengguna tidak kewalahan menghadapi daftar tugas panjang.
2. **Energy-Aligned & Guilt-Free Adaptive Rescheduling:** Penjadwalan otomatis yang menyelaraskan intensitas tugas dengan ritme energi harian (*Ritme Pagi*, *Ritme Stabil*, *Ritme Malam*), gaya kerja (*Terstruktur* / *Fleksibel*), rentang jam kerja, jeda istirahat kognitif, dan Jam Tenang (*Quiet Hours*) — tanpa bahasa menghakimi (*zero punitive vocabulary*).
3. **Anti-Burnout Daily Capacity Guardrail:** Pembatasan kapasitas sehat harian (maksimal **8,0 jam / 480 menit**) dengan indikator beban kerja empat tingkat (`LIGHT`, `OPTIMAL`, `NEAR_CAPACITY`, `OVERLOAD`).
4. **Calm Architectural UI & Multi-Platform Parity:** Antarmuka bersih berbasis tipografi `Inter` (angka tabular `tnum`), aksesibilitas **WCAG 2.1 AAA**, Mode Terang dan Mode Gelap bebas efek neon (*Matte Architectural Slate*), dukungan dwibahasa penuh (Bahasa Indonesia & Inggris), serta dukungan lintas platform (Web/PWA, REST API Server, dan klien Mobile Flutter).

---

## 2. Arsitektur Monorepo & Tech Stack

Sistem dikelola sebagai monorepo **Turborepo + npm Workspaces** yang terdiri dari 3 aplikasi (`apps/*`) dan 3 paket bersama (`packages/*`).

```mermaid
flowchart TD
    subgraph Clients["Klien Pengguna"]
        WEB["Web App & PWA (Next.js 16 + React 18 + Tailwind CSS)"]
        MOB["Mobile App (Flutter + Riverpod + Drift SQLite)"]
    end

    subgraph Shared["Paket Bersama (packages/*)"]
        CTR["@focient/contracts (Zod Schemas, DTOs, Timezone)"]
        TOK["@focient/ui-tokens (DTCG Tokens, CSS/JSON/Dart, SVG Icons)"]
        DBPKG["@focient/database (Prisma ORM Client & Schema)"]
    end

    subgraph Backends["Layanan Backend & API"]
        WAPI["Next.js App Router API (/api/*)"]
        SAPI["Express API Server (@focient/server :4000)"]
    end

    subgraph Infra["Infrastruktur & Eksternal"]
        PG[("PostgreSQL 16 (Prisma)")]
        RD[("Redis 7 + BullMQ Queue")]
        AUTH["Google OAuth 2.0 / Supabase Auth"]
        PUSH["Web Push (VAPID) / FCM / Email SMTP-REST"]
    end

    WEB --> WAPI
    WEB --> CTR
    WEB --> TOK
    MOB --> SAPI
    MOB --> TOK
    WAPI --> DBPKG
    WAPI --> AUTH
    WAPI --> PUSH
    SAPI --> CTR
    SAPI --> DBPKG
    SAPI --> RD
    SAPI --> AUTH
    SAPI --> PUSH
    DBPKG --> PG
```

### Inventaris Workspace & Teknologi

| Workspace / Direktori | Nama Paket | Teknologi Utama | Peran dalam Sistem |
| :--- | :--- | :--- | :--- |
| `apps/web` | `@focient/web` | Next.js `16.4.6`, React `18.3`, TypeScript `5.6`, Tailwind CSS `3.4`, TanStack React Query `5`, Zustand `4`, Framer Motion, `web-push`, `@supabase/supabase-js` | Aplikasi web utama, PWA (`manifest.json` + `sw.js`), UI/UX dwibahasa, serta rute API Next.js (`/api/*`) |
| `apps/server` | `@focient/server` | Express `4.21`, TypeScript `5.6`, Zod `4.6`, `bcryptjs`, `jsonwebtoken`, `google-auth-library`, `helmet`, `cors`, `express-rate-limit`, `ioredis`, `bullmq` | REST API backend terdedikasi (port `4000`) untuk klien Mobile/Web, antrean background job, ekspor `.ics`, dan mesin algoritma inti |
| `apps/mobile` | `focient_mobile` | Flutter (Dart `>=3.0`), `flutter_riverpod`, `drift` + `sqlite3_flutter_libs`, `flutter_local_notifications`, `workmanager`, `google_sign_in`, `reorderables` | Aplikasi mobile Android & iOS (65 file Dart) dengan penyimpanan lokal offline-first dan sinkronisasi DTO ke server |
| `packages/database` | `@focient/database` | Prisma `6.12`, PostgreSQL `16` | Skema database terpusat (`schema.prisma`), migrasi, dan Prisma Client bersama |
| `packages/contracts` | `@focient/contracts` | TypeScript, Zod `4.6` | Kontrak validasi skema (`schemas.ts`), DTO lintas platform (`dtos.ts`), dan utilitas zona waktu/DST (`timezone.ts`) |
| `packages/ui-tokens` | `@focient/ui-tokens` | DTCG Design Tokens Generator (CSS, JSON, Dart) | Sumber kebenaran tunggal untuk warna, tipografi `Inter`, ikon SVG (*outline* & *filled*), dan pemeriksaan kontras WCAG AAA |

---

## 3. Spesifikasi Fitur & Halaman Web (`apps/web`)

### 3.1 Peta Rute Halaman (`apps/web/src/app`)

| Kelompok | Rute | Fungsi Utama |
| :--- | :--- | :--- |
| **Marketing & Publik** | `/`, `/about`, `/guidance` | Halaman arahan (*Landing Page*), profil filosofi produk, dan panduan penggunaan |
| **Autentikasi** | `/login`, `/register`, `/auth/login`, `/auth/register`, `/auth/authentication`, `/auth/otp`, `/auth/verify-otp`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/callback` | Masuk email/kata sandi, registrasi + OTP 6 digit, Google OAuth 2.0 / Supabase PKCE callback, lupa & atur ulang kata sandi berbasis OTP |
| **Onboarding (5 Langkah)** | `/onboarding` | Alur penyiapan awal: (1) Profil & Ruang Kerja, (2) Ritme Energi Harian, (3) Rentang Jam Kerja & Jeda, (4) Tugas Pertama, (5) Tinjauan & Aktivasi |
| **Aplikasi Utama (`MainAppShell`)** | `/dashboard` | **Beranda:** Ringkasan 3 Prioritas Utama, Linimasa Hari Ini, Tambah Cepat Tugas (*Quick Add*), status Beban Kerja & Ritme Energi Kognitif, serta peringatan penyesuaian jadwal |
| | `/today` & `/plan` | **Rencana Hari Ini:** Mesin Penjadwalan Ritme Energi & Penyesuaian (ringkasan 4 aturan aktif + usulan *Didahulukan* / *Diseimbangkan* / *Dikesampingkan*), 3 Prioritas Utama, Linimasa Interaktif, dan Antrean Tugas (*Backlog*) dengan tombol *Atur Otomatis* |
| | `/tasks` & `/tasks/[id]` | **Daftar Tugas:** Pencarian, filter status/kategori/prioritas, tampilan kalender & daftar, tugas berulang (*recurring tasks*), modal tambah/detail tugas |
| | `/rescheduling` | **Penyesuaian Jadwal Adaptif:** Evaluasi beban berlebih dan penataan ulang jadwal otomatis tanpa penalti |
| | `/insights` | **Refleksi & Analitik:** Grafik distribusi beban 7 hari (mengikuti hari mulai minggu Senin/Minggu), perbandingan minggu ini vs minggu lalu, statistik penyelesaian & waktu dihemat |
| | `/settings` | **Pengaturan Ruang Kerja (6 Tab):** (1) Profil & Akun, (2) Ritme & Kapasitas, (3) Kategori Tugas, (4) Notifikasi & Jam Tenang, (5) Integrasi & Sinkronisasi, (6) **Referensi Tampilan** (*Mode Terang / Mode Gelap / Ikuti Sistem* + fondasi Tema Tampilan) |

### 3.2 Fitur UX & Kemampuan Khusus Web/PWA
- **Penyederhanaan Prioritas Tugas:** Saat membuat tugas (di `AddTaskModal` maupun *Quick Add*), memilih **Kategori Tugas** menampilkan intensitas fokus bawaannya (*Tinggi* / *Sedang* / *Rendah*) yang tetap dapat diubah, diikuti 1 baris **Dampak prioritas** secara langsung.
- **Tooltip Informatif Anti-Terpotong (`InfoTooltip`):** Menggunakan `createPortal` + posisi `fixed` yang menjepit posisi horizontal/vertikal di dalam viewport (`12px` margin aman) dengan pemicu tipografis `?` tanpa ikon dekoratif.
- **Kontrol Simpan Eksplisit pada Pengaturan:** Tidak ada autosave redundan; perubahan yang belum disimpan memunculkan tombol *Batalkan* / *Simpan Perubahan* pada header dan menahan perpindahan halaman dengan dialog konfirmasi bersih 2 tombol (*Batal Simpan* / *Simpan Perubahan*).
- **Input Waktu 24 Jam (`TimePicker24`) & Kalender (`DatePickerField`):** Mendukung ketik langsung angka dengan normalisasi otomatis (`HH:mm`), pencegahan input rusak, dan kesesuaian awal minggu (Senin/Minggu).
- **PWA Installable & Web Push:** Dilengkapi `manifest.json` (`display: standalone`, ikon `192x192`, `512x512`, dan *maskable*), Service Worker (`sw.js`) untuk notifikasi background `push` & `notificationclick`, serta akses langsung ke Pengaturan di header/navigasi mobile.
- **Command Palette (`Cmd/Ctrl + K`) & Pusat Notifikasi:** Navigasi cepat berbasis keyboard dan pusat notifikasi dalam aplikasi dengan filter kategori.

---

## 4. Mesin & Algoritma Inti

Sistem FoCient menjalankan 5 mesin algoritmik utama (tersedia di `apps/server/src/engine/` dan versi sinkron klien di `apps/web/src/lib/`):

| No | Mesin / Algoritma | File Implementasi | Mekanisme Kerja |
| :---: | :--- | :--- | :--- |
| 1 | **Workload & Daily Capacity Engine** | `apps/server/src/engine/workload.engine.ts` (`workload-engine.ts`) | Menghitung rasio menit terjadwal terhadap kapasitas harian (maks. 480 menit): `< 50%` (`LIGHT`), `50–75%` (`OPTIMAL`), `76–90%` (`NEAR_CAPACITY`), `> 90%` (`OVERLOAD` — memicu peringatan hangat Amber) |
| 2 | **Silent Placement Engine** | `apps/server/src/engine/silent-placement.engine.ts` (`placement-engine.ts`) | Mencari celah kosong (*Celah Awal*, *Celah Antar-Tugas* dengan buffer istirahat default 10 menit, *Celah Akhir*) sebelum `endWorkTime`; memprioritaskan tugas Top-3 pada penempatan massal |
| 3 | **Adaptive Reschedule / Ripple Shift Engine** | `apps/server/src/engine/adaptive-reschedule.engine.ts` (`reschedule-engine.ts`) | Menghitung pergeseran berantai (*ripple shift*) ketika tugas tertunda atau melampaui kapasitas, tetap menyisipkan jeda pemulihan, dan mencatat jejak audit pada `reschedule_audit_logs` |
| 4 | **Top 3 Priorities Resolver** | `apps/server/src/engine/top3-priorities.engine.ts`, `apps/web/src/lib/top3-priority.ts` | Menegakkan kuota ketat **maksimal 3 tugas aktif** per hari dengan hierarki: (1) Pin eksplisit `TOP_3`, (2) Fokus tinggi / kategori *Deep Focus*, (3) Keselarasan jam puncak Ritme Energi, (4) Durasi pengerjaan terbesar, (5) Urutan pembuatan (FIFO) |
| 5 | **Energy-Aligned Daily Scheduler** | `apps/web/src/lib/energy-scheduler.ts` | Menilai skor keselarasan (`0–100%`) dan menyusun jadwal berdasarkan 4 aturan aktif: **Ritme Energi** (*Ritme Pagi* `07:00–12:00`, *Ritme Stabil* `09:00–15:00`, *Ritme Malam* `18:00–00:00`), **Gaya Penjadwalan** (*Terstruktur* vs *Fleksibel* anti-kelelahan beruntun), **Rentang Jam Kerja**, dan **Jam Tenang**; memberi label per usulan (`Didahulukan`, `Diseimbangkan`, `Dikesampingkan`) |

---

## 5. Skema Database (`packages/database/schema.prisma`)

Database menggunakan **PostgreSQL 16** via **Prisma ORM** dengan **13 model tabel** dan **8 enum**.

### 5.1 Enum Domain
- `TaskPriority`: `TOP_3`, `REGULAR`, `NORMAL`, `LOW`
- `TaskStatus`: `TODO`, `IN_PROGRESS`, `NEEDS_ADJUSTMENT`, `COMPLETED`
- `ScheduleBlockType`: `TASK`, `BUFFER`, `BREAK`, `FOCUS_SESSION`
- `CapacityStatus`: `LIGHT`, `OPTIMAL`, `NEAR_CAPACITY`, `OVERLOAD`
- `NotificationType`: `FOCUS_REMINDER`, `CAPACITY_WARNING`, `RIPPLE_SUGGESTION`, `DAILY_SUMMARY`
- `MotivationType`: `IDENTITY_DRIVEN`, `ACHIEVEMENT_DRIVEN`, `DISCIPLINE_DRIVEN`, `SOCIAL_DRIVEN`
- `EnergyLevel`: `LOW`, `MEDIUM`, `HIGH`
- `OtpType`: `REGISTRATION`, `PASSWORD_RESET`

### 5.2 Daftar Model Tabel

| Model Prisma | Tabel PostgreSQL | Deskripsi & Relasi Utama |
| :--- | :--- | :--- |
| `User` (D1) | `users` | Profil pengguna, kredensial hash, ritme kerja, gaya penjadwalan, jam kerja, batas kapasitas, zona waktu (`Asia/Jakarta`), status onboarding, metrik konsistensi, serta relasi ke semua entitas milik pengguna |
| `Category` (D2) | `categories` | Kategori tugas milik pengguna (`name`, `colorToken`, `isDefault`), berelasi 1-ke-N ke `Task` |
| `Task` (D3) | `tasks` | Entitas tugas lengkap: judul, catatan, durasi, prioritas, intensitas (`focusType`, `energyLevel`), jadwal, jeda istirahat (`restMinutes`, `needRestAfter`), backlog, dan pola berulang (`isRecurring`, `recurrencePattern`, `recurrenceDays`) |
| `ScheduleBlock` | `schedule_blocks` | Blok waktu pada linimasa (`TASK`, `BUFFER`, `BREAK`, `FOCUS_SESSION`) beserta status kunci (`isLocked`) |
| `WorkloadDaily` (D4) | `user_capacities` | Agregasi beban kerja harian unik per `(userId, date)` (`allocatedMinutes`, `capacityPercentage`, `status`, `isOverloaded`) |
| `ActivityLog` (D5) | `activity_logs` | Log eksekusi tugas selesai (`actualDurationMinutes`, `energyLevel`, `moodRating`, `reflectionNotes`) untuk analitik refleksi |
| `RescheduleAuditLog` (D6) | `reschedule_audit_logs` | Jejak audit perubahan waktu per tugas (`previousStartTime`, `newStartTime`, `reasonMessage`) |
| `RescheduleLog` | `reschedule_logs` | Ringkasan eksekusi penyesuaian jadwal massal (`delayedTaskId`, `delayMinutes`, `tasksShifted`) |
| `Notification` | `notifications` | Kotak masuk notifikasi dalam aplikasi (`title`, `message`, `type`, `isRead`) |
| `Otp` | `otps` | Penyimpanan OTP persisten ter-hash HMAC-SHA256 (`type`, `expiresAt`, `attempts`, `maxAttempts: 5`, `usedAt`, `lastSentAt`) |
| `Session` | `sessions` | Manajemen sesi persisten (`tokenHash`, `refreshToken`, `userAgent`, `ipAddress`, `expiresAt`, `revokedAt`) |
| `DeviceToken` | `device_tokens` | Token perangkat push multi-platform (`ANDROID`, `IOS`, `WEB` beserta kredensial Web Push `deviceInfo`) |
| `NotificationPreference` | `notification_preferences` | Preferensi saluran & tipe notifikasi serta rentang Jam Tenang (`quietHoursStart`, `quietHoursEnd`) |

---

## 6. Spesifikasi API (Web Next.js & Express Server)

### 6.1 Rute API Next.js (`apps/web/src/app/api/**`) — 24 Endpoint

| Domain | Endpoint | Metode | Proteksi & Fungsi |
| :--- | :--- | :--- | :--- |
| **Auth** | `/api/auth/register`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/me` | `POST`, `GET` | Registrasi, login (auto-upgrade hash), logout + pencabutan sesi, dan pembacaan profil sesi via cookie `HttpOnly` |
| **OTP & Recovery** | `/api/auth/send-otp`, `/api/auth/verify-otp`, `/api/auth/forgot-password`, `/api/auth/reset-password` | `POST` | OTP registrasi 6 digit & pemulihan kata sandi wajib OTP (anti-user-enumeration, cooldown 30 detik, rate-limited) |
| **OAuth** | `/api/auth/google` | `GET`, `POST` | OAuth 2.0 Authorization Code dengan cookie CSRF `state` (`GET`) serta verifikasi token Supabase / Google ID Token (`POST`) |
| **Onboarding & Settings** | `/api/onboarding`, `/api/onboarding/complete`, `/api/settings` | `GET`, `POST`, `PUT` | Penyiapan awal 5 langkah, pembaruan profil, ritme energi, kapasitas sehat (maks. 480m), dan preferensi Jam Tenang |
| **Tasks & Categories** | `/api/tasks`, `/api/tasks/[id]`, `/api/categories` | `GET`, `POST`, `PUT`, `PATCH`, `DELETE` | CRUD tugas & kategori terisolasi per `userId` dengan validasi panjang/rentang/format waktu |
| **Scheduling & Workload** | `/api/schedule/rebalance`, `/api/workload` | `POST`, `GET` | Penerapan jadwal adaptif secara batch dan perhitungan persentase beban harian & distribusi mingguan |
| **Notifications & Push** | `/api/notifications`, `/api/notifications/vapid-key`, `/api/notifications/subscribe`, `/api/notifications/push` | `GET`, `POST`, `PUT`, `DELETE` | Manajemen notifikasi dalam aplikasi, kunci publik VAPID, langganan Web Push (HTTPS publik), dan pengiriman push terautentikasi khusus pemilik sesi |
| **Realtime** | `/api/realtime` | `GET` | Server-Sent Events (SSE) terautentikasi dengan batas maks. 5 stream per pengguna dan pembersihan otomatis saat disconnect |
| **Dev Utilities** | `/api/dev/clean-user`, `/api/dev/reset-db` | `POST` | Utilitas testing dengan kunci ganda (diblokir di production; membutuhkan `ENABLE_DEV_ENDPOINTS=true` di luar test) |

### 6.2 Rute API Express Server (`apps/server/src/modules/**`)
Terdokumentasi juga pada [`docs/api/openapi.yaml`](../api/openapi.yaml):
- **Health:** `GET /health`, `GET /ready` (cek koneksi PostgreSQL)
- **Auth & Onboarding (`/api/auth`, `/api/onboarding`):** `/send-otp`, `/verify-otp`, `/forgot-password`, `/verify-reset-otp`, `/reset-password`, `/register`, `/login`, `/refresh` (Refresh Token Rotation), `/logout`, `/google` (Google OIDC via `google-auth-library`), `/me`, `/profile`, `/onboarding`
- **Tasks (`/api/tasks`):** `GET /`, `GET /top-3`, `GET /:id`, `POST /`, `POST /complete`, `PATCH /:id`, `DELETE /:id`
- **Categories (`/api/categories`):** `GET /`, `POST /`, `DELETE /:id`
- **Schedule, Today Plan & Timeline (`/api/schedule`, `/api/today-plan`, `/api/timeline`):** `GET /`, `GET /today-plan`, `GET /weekly`, `GET /triggers`, `GET /capacity/daily`, `POST /rebalance`, `POST /backlog/schedule`, `GET /export/ics` & `GET /export.ics` (ekspor standar RFC 5545 iCalendar)
- **Insights (`/api/insights`):** `GET /daily`, `GET /weekly`, `GET /weekly-summary`, `GET /metrics`
- **Notifications (`/api/notifications`):** `GET /`, `PATCH /:id/read`, `GET/PATCH /preferences`, pendaftaran & penghapusan `DeviceToken` (FCM/Web Push)
- **Infrastruktur Tambahan Server:** Cache Redis dengan fallback in-memory (`redis.ts`), antrean job BullMQ dengan fallback in-memory (`queue.ts`), utilitas DST/zona waktu IANA (`timezone.util.ts`), dan ekstensi AI (`extensions/ai.extension.ts`).

---

## 7. Aplikasi Mobile (`apps/mobile`)

Klien mobile native berbasis **Flutter** (`apps/mobile/lib/` — 65 file Dart) disusun dengan arsitektur berlapis:
- **`core/`:** Konfigurasi aplikasi, utilitas format waktu/zona waktu, dan konstanta domain.
- **`data/`:** Skema penyimpanan lokal offline-first berbasis **Drift (SQLite)**, HTTP client sinkronisasi API ke `@focient/server`, serta `TaskDtoMapper` yang teruji kompatibilitas penuhnya terhadap payload JSON server (`apps/server/test/dto-compatibility.test.ts`).
- **`presentation/`:** State management **Riverpod**, sistem komponen & tema yang berbagi token langsung dari `packages/ui-tokens` (`focient_ui_tokens.dart`), drag-and-drop (`reorderables`), Google Sign-In, serta notifikasi lokal terjadwal (`flutter_local_notifications` + `workmanager`).

---

## 8. Sistem Desain, Aksesibilitas & Mode Gelap

- **Tipografi & Token (`packages/ui-tokens`):** 100% keluarga font `Inter` dengan `tabular-nums` (`tnum`) untuk seluruh angka durasi, jam, dan persentase.
- **Standar Aksesibilitas:** Rasio kontras **WCAG 2.1 AAA** ($\ge 7{,}0:1$ untuk teks normal), indikator fokus keyboard, dukungan `prefers-reduced-motion`, landmark semantik, dan indikasi status multi-sensorik (tidak hanya mengandalkan warna).
- **Mode Gelap Bebas Efek Neon (*Zero-Neon Dark Mode*):**
  - Dikelola pada tab **`Referensi Tampilan`** (`Mode Terang`, `Mode Gelap`, `Ikuti Sistem`) dengan anti-FOUC inline script di `layout.tsx`.
  - Palet *Matte Architectural Slate* (`#0B1120` kanvas, `#131C2E` kartu, `#26344C` border, `#EEF2F7` teks utama) dengan kontras ikon/tombol/aset yang dikalibrasi secara khusus dan nol perubahan pada Mode Terang.
- **Lokalisasi Dwibahasa (`id` & `en`):** Kamus terpusat di `copywriting.ts` dan helper lokalisasi ritme/intensitas di `energy-scheduler.ts` tanpa kebocoran istilah campuran.

---

## 9. Arsitektur Keamanan (Status Terkini Pasca-Hardening P0–P2)

| Lapisan Keamanan | Kontrol yang Terpasang |
| :--- | :--- |
| **Autentikasi & Sesi** | Cookie sesi `HttpOnly`, `SameSite=Lax`, `Secure` (production); penyimpanan hash token SHA-256 di DB (tidak menyimpan token plaintext atau kata sandi di `localStorage`); pencabutan semua sesi saat ganti/reset kata sandi; Refresh Token Rotation di `@focient/server` |
| **Kriptografi Kata Sandi** | Web: PBKDF2-HMAC-SHA512 **210.000 iterasi + random salt 16-byte per pengguna** dengan upgrade transparan akun lama; Server: `bcryptjs`; panjang kata sandi min. 8 karakter |
| **Verifikasi OAuth & OTP** | Google OAuth diverifikasi kriptografis server-side (Supabase `/auth/v1/user` atau Google ID Token `aud`/`iss`/`exp`/`email_verified`) + cookie CSRF `state`; OTP 6 digit disimpan sebagai HMAC-SHA256 hash, sekali pakai, maks. 5 percobaan, cooldown 30 detik, tanpa kode bypass hardcoded |
| **Proteksi Jaringan & Header** | Express: `helmet`, CORS allowlist, `express-rate-limit` (auth/OTP/global); Web: `poweredByHeader: false`, CSP, HSTS (production), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, dan rate limiter per IP/email pada seluruh rute auth & Web Push |
| **Otorisasi & Anti-Abuse** | Filter ketat kepemilikan `userId` pada semua query Prisma (anti-IDOR); penguncian Web Push & validasi endpoint HTTPS publik (anti-SSRF); validasi path redirect internal; SSE `/api/realtime` terautentikasi (maks. 5 stream/user); dual-gate pada `/api/dev/*` |
| **Manajemen Secret** | `.env`, `packages/database/.env`, dan local fallback DB dikecualikan di `.gitignore` dan dihapus dari Git index; nol hardcoded `VAPID_PRIVATE_KEY` |

---

## 10. Pengujian Otomatis, Infrastruktur & CI/CD

### 10.1 Cakupan Pengujian Otomatis

| Lapisan Uji | Perintah | Jumlah & Cakupan |
| :--- | :--- | :--- |
| **Design Tokens** | `npm run test:tokens` | Validasi token DTCG, 100% font Inter, kontras WCAG AAA, dan bebas kosakata menghakimi |
| **Typecheck Monorepo** | `npm run typecheck` | Pemeriksaan TypeScript ketat pada **5/5 paket** (`contracts`, `database`, `server`, `ui-tokens`, `web`) |
| **Web Test Suite** | `npm run test:web` | **19 file uji / 173 test case** (autentikasi, aksesibilitas E2E, kalender & notifikasi, copywriting, empty/error/loading/interactive/success states, PWA Web Push, tugas berulang, Top-3, scheduler, dan suite keamanan P0/P1/P2) |
| **Server Test Suite** | `npm run test:server` | **10 file uji / 96 test case** (DTO/mobile compatibility, 4 engine algoritma, security & auth, timezone & DST, system flow, PRD alignment, dan integrasi PostgreSQL) |
| **Coverage & Smoke Test** | `npm run test:coverage`, `npm run smoke` | Penegakan ambang cakupan engine, pemeriksaan artefak build (CSS/JSON/Dart/dist/.next), dan boot test `/health` |
| **Mobile (Flutter)** | `flutter analyze` & `flutter test` | Analisis statis dan unit/widget test aplikasi mobile di CI |

### 10.2 Kontainerisasi, CI/CD & Struktur Dokumentasi
- **Docker Compose ([`docker-compose.yml`](../../docker-compose.yml)):** Mengorkestrasi 4 layanan (`postgres:16-alpine`, `redis:7-alpine`, `focient-server`, `focient-web`) lengkap dengan `healthcheck` dan volume persisten.
- **GitHub Actions ([`ci.yml`](../../.github/workflows/ci.yml)):** Menjalankan service PostgreSQL 16 + Redis 7, `prisma migrate deploy`, generasi & uji token, typecheck, build penuh, uji server + web + coverage + smoke, analisis & uji Flutter, pemindaian kerentanan `npm audit`, serta verifikasi build Docker image untuk server dan web.
- **Dokumentasi Terorganisasi ([`docs/README.md`](../README.md)):**
  - Spesifikasi Sistem & 6 *Architecture Decision Records* ([`docs/architecture/adr/`](adr/README.md))
  - Kontrak OpenAPI 3.1 ([`docs/api/openapi.yaml`](../api/openapi.yaml))
  - Master Changelog ([`CHANGELOG.md`](../../CHANGELOG.md)) & arsip changelog per sprint ([`docs/changelogs/`](../changelogs/README.md))
  - Laporan Audit & Matriks Resolusi ([`docs/audits/`](../audits/README.md))
  - Runbook Lokal & Deployment ([`local-setup.md`](../runbooks/local-setup.md), [`deployment.md`](../runbooks/deployment.md))

---

## 11. Ringkasan Review Sistem & Rekomendasi Pengembangan Selanjutnya

Secara keseluruhan, fondasi arsitektur, kualitas UI/UX, algoritma inti, pengujian, dan keamanan sistem FoCient berada pada kondisi yang solid dan siap untuk pengujian *staging* yang intensif. Beberapa peluang penyempurnaan strategis untuk fase berikutnya:

1. **Konsolidasi Dual-Backend (`apps/web/src/app/api` vs `apps/server`):** Saat ini logika domain dan autentikasi tersedia secara paralel di rute API Next.js dan Express server. Ke depan, pertimbangkan menjadikan salah satu sebagai *Single Source of Truth* (atau memproksi rute Next.js ke `@focient/server`) agar pemeliharaan logika bisnis, rate limiting, dan skema validasi tidak terduplikasi.
2. **Distributed Rate Limiter pada Web App:** Rate limiter di `apps/web/src/lib/security.ts` saat ini menggunakan penyimpanan *in-memory* per instance. Untuk deployment serverless multi-instance (mis. Vercel), integrasikan ke **Redis / Upstash** agar batas laju konsisten lintas region/container.
3. **Trigger CI pada Branch `staging`:** Pada `.github/workflows/ci.yml`, pemicu CI saat ini memantau branch `[main, development]`. Tambahkan `staging` ke daftar pemicu agar setiap push/PR ke `staging` otomatis tervalidasi oleh pipeline CI penuh.
4. **Higiene Repositori & Rotasi Secret Operasional:** Pastikan rotasi kredensial yang pernah ada di riwayat `.env` sebelumnya sudah dilakukan di lingkungan hosting, serta sediakan `OTP_SECRET`, `VAPID_PRIVATE_KEY`, dan `DATABASE_URL` melalui manajemen secret platform deployment.
5. **Upgrade React 19 (Persiapan Next.js 17):** Next.js `16.4.6` sudah menampilkan peringatan depresiasi dukungan React 18 untuk Next.js 17; jadwalkan migrasi ke React 19 pada sprint pemeliharaan mendatang.

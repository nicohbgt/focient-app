# Changelog — FoCient (Focus & Efficient)

Seluruh perubahan penting pada monorepo **FoCient (Focus & Efficient)** dicatat secara kronologis pada dokumen ini. Rincian teknis, daftar file, dan bukti verifikasi tiap sprint tersedia pada arsip di direktori [`docs/changelogs/`](docs/changelogs/README.md).

---

## [2026-12-06 – 2026-12-07] — Standardisasi Nama Sistem & Reorganisasi Dokumentasi
> Arsip lengkap: [`docs/changelogs/2026-12-06-branding-and-docs-reorg.md`](docs/changelogs/2026-12-06-branding-and-docs-reorg.md)

### Changed
- Menyeragamkan nama sistem menjadi **FoCient (Focus & Efficient)** secara konsisten di seluruh repositori (`README.md`, `package.json`, `apps/web/public/manifest.json`, footer web, template email web & server, `docs/api/openapi.yaml`, `apps/mobile/pubspec.yaml`, dan spesifikasi sistem).
- Mereorganisasi seluruh dokumentasi monorepo ke struktur terstandar di `docs/` (`architecture/`, `architecture/adr/`, `api/`, `changelogs/`, `audits/`, `runbooks/`) serta menambahkan `CHANGELOG.md` utama di root dan portal indeks `docs/README.md`.
- Memperbarui tautan internal dokumentasi menjadi tautan relatif portabel dan menyelaraskan `README.md` dengan versi stack terbaru (Next.js 16, 173 web tests, 96 server tests).

---

## [2026-12-04] — Penguatan Keamanan (P0/P1/P2), Mode Gelap Bebas Neon & Refactoring UX
> Arsip lengkap: [`docs/changelogs/2026-12-04-ux-darkmode-and-security.md`](docs/changelogs/2026-12-04-ux-darkmode-and-security.md)  
> Commit: `ca51931`, `37b218c`, `48290b3`, `3b15f1e`

### Security (P0, P1 & P2 Hardening)
- **P0 — Reset Kata Sandi Wajib OTP & Anti-User-Enumeration:** `POST /api/auth/forgot-password` menerbitkan OTP 6 digit `PASSWORD_RESET` ter-hash dan mengembalikan respons generik `200 OK`; `POST /api/auth/reset-password` wajib memverifikasi & mengonsumsi OTP tersebut sebelum memperbarui kata sandi.
- **P0 — Verifikasi Kriptografis Google OAuth & CSRF `state`:** `POST /api/auth/google` menolak payload `googleUser` mentah (`401`) dan memverifikasi `supabaseAccessToken` atau Google ID Token di server; `GET /api/auth/google` menerapkan cookie `focient_oauth_state` anti-Login-CSRF dan menghapus fallback auto-login demo.
- **P0 — Penghapusan Bypass OTP & Kebocoran `devCode`:** Menghapus kode OTP magic (`123456`/`512890`/`123123`), menyimpan hanya HMAC-SHA256 hash, menerapkan cooldown 30 detik, dan melarang pengembalian `devCode` di luar `NODE_ENV=development`.
- **P0 — Pembersihan Secret & Pelacakan Git:** Mengeluarkan `.env`, `packages/database/.env`, dan `.focient_local_auth_db.json` dari indeks Git, menghapus fallback hardcoded `VAPID_PRIVATE_KEY`, dan menghentikan penyimpanan token sesi/kata sandi plaintext di `localStorage` dan local DB.
- **P0 — Penguncian Web Push & Anti-IDOR/SSRF:** `/api/notifications/push` dan `/api/notifications/subscribe` mewajibkan sesi terautentikasi, menghapus broadcast publik & `targetUserId`/`guestUserId`, serta memvalidasi endpoint HTTPS publik dan path internal.
- **P1 — Cookie `HttpOnly`/`Secure`, OWASP Hashing, Rate Limit & Security Headers:** Seluruh sesi web memakai cookie `HttpOnly` + `SameSite=Lax` + `Secure` (production); hashing kata sandi ditingkatkan ke PBKDF2-HMAC-SHA512 **210.000 iterasi dengan random salt unik per pengguna**; rate limiter aktif di rute auth/push; `next.config.mjs` memasang CSP, HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, dan `Permissions-Policy`.
- **P2 — SSE Terautentikasi, Validasi Ketat & Dual-Gate Dev:** `/api/realtime` wajib sesi aktif (maks. 5 stream/pengguna); kata sandi min. 8 karakter dan validasi ketat pada `tasks/[id]`, `categories`, `settings`; endpoint `/api/dev/*` (Web & Server) dikunci ganda (`NODE_ENV !== 'production'` + `ENABLE_DEV_ENDPOINTS=true`).

### Added
- **Mode Gelap Bebas Efek Neon (*Matte Architectural Slate*) & Tab `Referensi Tampilan`:** Pilihan *Mode Terang*, *Mode Gelap*, *Ikuti Sistem*, fondasi Tema Tampilan, anti-FOUC script, adaptasi `FoCientWordmark` & `FoCientLogo`, serta kalibrasi kontras ikon/tombol/aset Mode Gelap.
- **Komponen `InfoTooltip` Anti-Terpotong:** Berbasis `createPortal` + posisi `fixed` yang menjepit posisi di dalam batas viewport secara otomatis.
- **Dokumentasi Spesifikasi Sistem & Suite Uji Keamanan:** Menambahkan `docs/architecture/system-specification.md` dan `apps/web/test/security-hardening.test.ts`.

### Changed & Fixed
- Menyederhanakan alur simpan Pengaturan (hapus banner amber redundan, tahan navigasi `<Link>` saat dirty, dialog konfirmasi bersih tanpa ikon dekoratif dengan 2 pilihan: *Batal Simpan* / *Simpan Perubahan*).
- Memurnikan UX writing Bahasa Indonesia/Inggris (*Ritme Pagi / Stabil / Malam*, *Prioritas Utama*, *Antrean Tugas*, *Atur Otomatis*).
- Memperkuat dampak **Ritme Energi**, **Gaya Penjadwalan**, **Jam Kerja**, dan **Jam Tenang** pada `energy-scheduler.ts` & `top3-priority.ts` dengan label aksi per usulan (*Didahulukan*, *Diseimbangkan*, *Dikesampingkan*).
- Menyederhanakan UI/UX prioritas tugas pada form tambah tugas (*Kategori* → intensitas bawaan + 1 baris *Dampak prioritas*).

---

## [2026-12-03] — Website Rework, Energy Auto-Scheduler, Top-3 Quota & Mobile PWA
> Arsip lengkap: [`docs/changelogs/2026-12-03-web-rework-and-top3.md`](docs/changelogs/2026-12-03-web-rework-and-top3.md)  
> Commit: `15285cc`, `2fe02fe`

### Added
- **Mesin Penjadwalan Ritme Energi (`energy-scheduler.ts`):** Skor keselarasan energi `0–100%`, penjadwalan otomatis batch ke `/api/schedule/rebalance` dengan dukungan Undo, serta rekomendasi slot bebas bentrok 1-klik.
- **Resolver Kanonikal Top 3 (`top3-priority.ts`):** Menegakkan kuota ketat maksimal 3 tugas prioritas utama aktif per hari sesuai Algoritma 4.
- **Aset Ikon PWA Presisi:** Menambahkan ikon `192x192`, `512x512`, *maskable*, dan `apple-touch-icon.png` (`180x180`).
- **Suite Regresi Komprehensif:** `apps/web/test/rework-dec2026-comprehensive.test.ts`.

### Fixed
- Memperbaiki bug Onboarding Phase 2 yang terpental kembali ke Phase 1 saat memilih ritme energi (`updateStoredUser` tanpa event reset).
- Memperbaiki input jam 24 jam (`TimePicker24` & `normalizeTime24Input`) agar pengetikan angka + `Enter` tidak menghasilkan jam rusak (`16:`, `0`, `68:8`).
- Memperbaiki validasi *Quick Add* Dashboard agar tidak mereset form saat jam mulai kosong.
- Memperbaiki persistensi Pengaturan ke PostgreSQL (timeout dinaikkan ke `5000ms`, perbaikan nilai `0` menit jeda, kontrol simpan eksplisit tanpa autosave redundan).
- Menambahkan akses langsung Pengaturan pada header & navigasi bawah Mobile PWA.
- Menghapus ikon dekoratif berlebih dan kartu redundan pada hasil refactoring.

---

## [2026-11-26] — Integrasi Google OAuth PKCE, Sinkronisasi Profil & Migrasi DB
> Commit: `f11a6fb`, `07a037a`, `fdc52e9`, `d8f44cb`, `831a1e5`, `05a98fa`

### Added & Fixed
- Mengintegrasikan alur Supabase Google OAuth PKCE (`/auth/callback`) dan sinkronisasi avatar/provider Google di Beranda & Pengaturan.
- Menambahkan migrasi Prisma untuk kolom `avatarUrl` dan `provider` guna memperbaiki kegagalan CI pipeline di `main`.
- Menghilangkan *OAuth bouncing* dan *onboarding redirect loop* serta meningkatkan toleransi latensi database pooler.

---

## [2026-11-23 – 2026-11-25] — App Router Kanonikal, Paritas Mode Demo & Landing Page
> Commit: `6c8ae63` .. `3ab28c5`

### Added & Changed
- Bermigrasi ke rute file-based Next.js App Router kanonikal dengan *route groups* (`(app)`, `(auth)`, `(marketing)`).
- Menyelaraskan paritas penuh antara Mode Demo dan akun terdaftar (termasuk alur demo onboarding dan kategori umum).
- Menambahkan `TabTitleSynchronizer` (`[Nama Halaman] - FoCient`, bersih tanpa emoji lonceng) serta mengintegrasikan `@vercel/analytics`.
- Merapikan tipografi, navigasi, dan tata letak halaman Landing.

---

## [2026-11-20 – 2026-11-21] — Pondasi Monorepo, Build Produksi & Pipeline CI
> Commit: `c2286d9` .. `66c374d`

### Fixed & Changed
- Menetapkan build produksi webpack pada `@focient/web` untuk kompatibilitas resolusi ekstensi ESM.
- Menambahkan konfigurasi `globalEnv` pada `turbo.json`, memastikan `prisma generate` berjalan di fase build, serta memindahkan Tailwind/PostCSS/Autoprefixer agar build produksi stabil lintas platform.

# Changelog Pembaruan FoCient — 4 Desember 2026

Dokumen ini merangkum seluruh refactoring UX writing, penguatan mesin penjadwalan, penyederhanaan UI/UX prioritas tugas, penambahan tooltip informatif, serta implementasi Mode Gelap (*Zero-Neon Dark Mode*) pada aplikasi web FoCient.

---

## 1. Alur Simpan Pengaturan & Alert Pindah Halaman (Tanpa Redundansi & Tanpa Ikon Dekoratif)
- **File yang Diubah:**
  - `apps/web/src/screens/settings/SettingsScreen.tsx`
  - `apps/web/src/components/organism/ContextPreservationDialog.tsx`
  - `apps/web/src/components/i18n/copywriting.ts`
  - `apps/web/src/state/focient-store.tsx`
  - `apps/web/src/components/organism/NavBar.tsx`
  - `apps/web/src/screens/components/MainAppShell.tsx`
  - `apps/web/src/screens/components/AppNavigation.tsx`
- **Mekanisme:**
  - Kartu/banner amber redundan di bawah header *Pengaturan Ruang Kerja* dihapus sepenuhnya; status `Perubahan belum disimpan`, tombol `Batalkan`, dan tombol utama `Simpan Perubahan` tetap terpusat rapi pada kartu header.
  - Saat pengguna mengubah pengaturan tanpa menyimpan lalu mengklik menu lain, `safeNavigate(tab, event)` mencegah perpindahan halaman lebih dulu (`event.preventDefault()`) agar halaman Pengaturan tidak langsung tertutup sebelum pengguna memilih aksi.
  - Alert `ContextPreservationDialog` kini bersih tanpa ikon dekoratif (`SparklesIcon` dihapus), sinkron penuh dengan bahasa aktif pengguna, dan menyediakan tepat **2 pilihan tegas**:
    1. **`Batal Simpan`** (`Discard Changes`): membatalkan perubahan sementara (termasuk mengembalikan pratinjau tema) lalu berpindah halaman.
    2. **`Simpan Perubahan`** (`Save Changes`): menyimpan pengaturan ke database / penyimpanan lokal terlebih dahulu lalu berpindah halaman.

---

## 2. Konsistensi UX Writing & Pemurnian Bahasa Indonesia / Inggris
- **File yang Diubah:**
  - `apps/web/src/lib/energy-scheduler.ts`
  - `apps/web/src/screens/dashboard/DashboardScreen.tsx`
  - `apps/web/src/screens/plan/TodayPlanScreen.tsx`
  - `apps/web/src/screens/tasks/AddTaskModal.tsx`
  - `apps/web/src/screens/tasks/TaskDetailModal.tsx`
  - `apps/web/src/screens/settings/SettingsScreen.tsx`
  - `apps/web/src/screens/onboarding/Step2RhythmScreen.tsx`
  - `apps/web/src/screens/landing/LandingPageScreen.tsx`
- **Perbaikan Utama:**
  - Menambahkan helper `getLocalizedRhythmLabel()` dan `getLocalizedFocusLabel()` sehingga mode Bahasa Indonesia tidak lagi menampilkan istilah Inggris:
    - `Early Bird` → **`Ritme Pagi`** | `Steady Pacer` → **`Ritme Stabil`** | `Night Owl` → **`Ritme Malam`** (ID internal database tetap konsisten).
    - `Top 3 Focus` → **`Prioritas Utama`** (ID) / `Top 3 Focus` (EN).
    - `Backlog` → **`Antrean Tugas`** (ID) / `Backlog` (EN).
    - `Auto-Atur Jam` / `Auto` → **`Atur Otomatis`** (ID) / `Auto-Schedule` (EN).
  - Menyeragamkan seluruh sapaan Bahasa Indonesia menjadi **`Anda`** dengan tata bahasa yang tenang, baku, dan bebas rasa bersalah (*guilt-free*).

---

## 3. Penguatan Dampak Ritme Energi, Gaya Penjadwalan, Jam Kerja & Jam Tenang
- **File yang Diubah:**
  - `apps/web/src/lib/energy-scheduler.ts`
  - `apps/web/src/lib/top3-priority.ts`
  - `apps/web/src/screens/plan/TodayPlanScreen.tsx`
  - `apps/web/src/screens/dashboard/DashboardScreen.tsx`
- **Mekanisme:**
  - `computeEnergyAlignmentScore()` dan `generateEnergyAlignedSchedule()` kini secara aktif mengevaluasi 4 aturan sekaligus:
    1. **Ritme Energi Harian** (*Ritme Pagi / Stabil / Malam*): mendahulukan tugas intensitas tinggi ke jam puncak energi dan menjadi pertimbangan pemecah seri pada resolusi **3 Prioritas Utama** (`resolveTop3Tasks`).
    2. **Gaya Penjadwalan** (*Terstruktur* vs *Fleksibel*): gaya *Terstruktur* mengelompokkan tugas berat di awal jam puncak, sedangkan gaya *Fleksibel* menyelingi tugas berat dengan tugas sedang/ringan serta mendeteksi kelelahan beruntun (`styleMismatchCount`).
    3. **Jam Mulai & Selesai Kerja:** mendeteksi tugas di luar jam kerja (`outsideWorkHoursCount`), menariknya ke rentang kerja aktif, dan menandai tugas berlebih berintensitas rendah/sedang sebagai **`Dikesampingkan`** (`priorityAction: 'deferred'`) agar batas kerja sehat tetap terlindungi.
    4. **Jam Tenang:** mendeteksi benturan Jam Tenang (`quietHoursConflictCount`) dan memindahkan tugas ke slot aman di luar jam istirahat.
  - Pada kartu *Penjadwalan Ritme Energi & Penyesuaian* di `TodayPlanScreen`, pengguna kini langsung melihat ringkasan 4 aturan aktif serta label status tiap usulan (**`Didahulukan`**, **`Diseimbangkan`**, atau **`Dikesampingkan`**).

---

## 4. Penyederhanaan UI/UX Prioritas Tugas & Penambahan Tooltip Ringkas (`InfoTooltip`)
- **File Baru & Diubah:**
  - `apps/web/src/components/primitive/InfoTooltip.tsx` *(baru)*
  - `apps/web/src/components/primitive/index.ts`
  - `apps/web/src/screens/tasks/AddTaskModal.tsx`
  - `apps/web/src/screens/dashboard/DashboardScreen.tsx`
  - `apps/web/src/screens/plan/TodayPlanScreen.tsx`
  - `apps/web/src/screens/insights/InsightsScreen.tsx`
  - `apps/web/src/screens/rescheduling/ReschedulingScreen.tsx`
  - `apps/web/src/screens/settings/SettingsScreen.tsx`
- **Mekanisme:**
  - Pada form input tugas (`AddTaskModal` & *Tambah Cepat Tugas* di Beranda), pengguna langsung melihat hubungan antara **Kategori Tugas** (menampilkan intensitas bawaannya, mis. *Bawaan Fokus: Tinggi*) dengan **Intensitas Tugas** yang tetap dapat diubah, diikuti 1 baris **Dampak prioritas** yang menjelaskan secara lugas apakah tugas masuk kandidat 3 Prioritas Utama & jam puncak, diseimbangkan, atau ditempatkan di luar jam puncak.
  - Komponen `InfoTooltip` minimalis (pemicu tipografis `?` tanpa ikon dekoratif mencolok, mendukung hover, klik/sentuh mobile, keyboard `Escape`, serta Mode Terang & Gelap) dipasang pada kartu dan bagian kunci di Beranda, Rencana Hari Ini, Refleksi, Penyesuaian Jadwal, Modal Tugas, dan Pengaturan.

---

## 5. Mode Gelap Tenang Bebas Efek Neon (*Zero-Neon Dark Mode*) & Tab `Referensi Tampilan`
- **File yang Diubah:**
  - `apps/web/src/app/globals.css`
  - `apps/web/src/app/layout.tsx`
  - `apps/web/src/components/brand/FoCientWordmark.tsx`
  - `apps/web/src/state/focient-store.tsx`
  - `apps/web/src/screens/settings/SettingsScreen.tsx`
- **Mekanisme:**
  - Menambahkan tab sub-menu ke-6 di Pengaturan bernama **`Referensi Tampilan`** (*Display Preferences*) untuk memisahkan pengaturan **Mode Warna** (`Mode Terang`, `Mode Gelap`, `Ikuti Sistem`) dan fondasi **Tema Tampilan** (`Tenang Standar`) agar siap dikembangkan untuk tema dekoratif di masa depan.
  - Menggunakan palet *Matte Architectural Slate* (`#0B1120` kanvas, `#131C2E` kartu, `#26344C` garis batas tipis, `#EEF2F7` teks utama, warna semantik matte lembut) dengan **nol efek neon** dan **nol perubahan pada Mode Terang**.
  - `FoCientWordmark` otomatis beralih ke versi terang di Mode Gelap, dan skrip inisialisasi di `layout.tsx` mencegah kilatan layar putih (*FOUC*) saat memuat halaman dalam Mode Gelap.

---

## 6. Hasil Verifikasi Otomatis

| Pemeriksaan | Perintah | Hasil |
| :--- | :--- | :--- |
| Typecheck Monorepo | `npm run typecheck` | **5/5 paket lolos** (`@focient/contracts`, `@focient/database`, `@focient/server`, `@focient/ui-tokens`, `@focient/web`) |
| Unit & Contract Test Web | `npm run test:web` | **173/173 tes lolos** (0 gagal), termasuk suite regresi UI/UX (`rework-dec2026-comprehensive.test.ts`) dan suite keamanan P0/P1/P2 (`security-hardening.test.ts`) |
| Unit & Integration Test Server | `npm run test:server` | **88 lolos, 0 gagal** (8 tes integrasi PostgreSQL dilewati otomatis tanpa `DATABASE_URL` lokal) |
| Production Build | `npm run build` | **4/4 paket & 28/28 rute Next.js berhasil dikompilasi** |
| End-to-End Smoke Test | `npm run smoke` | **Lolos** (build artifacts, guilt-free token guardrails, server `/health` UP) |

---

## 7. Perbaikan Lanjutan Layout Tooltip & Kontras Ikon/Aset Mode Gelap
- **File yang Diubah:**
  - `apps/web/src/components/primitive/InfoTooltip.tsx`
  - `apps/web/src/screens/dashboard/DashboardScreen.tsx`
  - `apps/web/src/components/organism/NavBar.tsx`
  - `apps/web/src/components/brand/FoCientLogo.tsx`
  - `apps/web/src/components/brand/FoCientWordmark.tsx`
  - `apps/web/src/components/organism/Modal.tsx`
  - `apps/web/src/components/primitive/Keyboard.tsx`
  - `apps/web/src/app/globals.css`
- **Mekanisme:**
  - **Tooltip Anti-Terpotong (`InfoTooltip.tsx`):** Direfaktor menggunakan `createPortal(..., document.body)` dengan posisi `fixed` berbasis `getBoundingClientRect()` yang otomatis menjepit posisi horizontal di dalam batas viewport (`12px` margin aman) serta membalik arah vertikal (`top` ↔ `bottom`) saat mendekati tepi atas/bawah layar. Tooltip pada kolom kanan Beranda (*Tambah Cepat Tugas* & *Ritme Energi Kognitif*) juga diarahkan `align="right"` sehingga tidak pernah keluar atau terpotong di tepi kanan layar.
  - **Kontras Ikon, Aset & Komponen Mode Gelap:**
    - Memetakan seluruh token `--color-neutral-*`, `--color-primary-*`, `--color-secondary-*`, `--color-warning-*`, `--color-danger-*`, `--empty-*`, `--loading-*`, `--success-*`, dan `--error-*` di bawah `[data-theme="dark"]`, serta menambahkan gaya kontras eksplisit untuk `.focient-btn--ghost` / `.focient-btn--outline` (termasuk tombol lipat sidebar yang sebelumnya gelap-di-atas-gelap), `.focient-info-trigger`, `.focient-top-nav`, `.focient-bottom-nav`, `.focient-modal-dialog`, `.focient-command-palette`, dan `input.bg-transparent` (pada `TimePicker24`).
    - Mengangkat kontras ikon sekunder & teks pendukung Mode Gelap (`.text-slate-400` → `#94A3B8`, `.text-slate-500` → `#A8B8CE`, `.text-slate-600` → `#C2D0E3`) secara tenang tanpa efek neon.
    - Mengubah kartu kapasitas beban kerja di `SideNavBar` serta modal/keyboard agar memakai variabel CSS adaptif (bukan warna terang statis), dan memperbarui `FoCientLogo` & `FoCientWordmark` agar logo/wordmark otomatis terang dan tajam di Mode Gelap.

---

## 8. Penguatan Keamanan Menyeluruh (P0, P1 & P2 Security Hardening)
- **File Baru & Diubah:**
  - `apps/web/src/lib/security.ts` *(baru — rate limiter, cookie HttpOnly/Secure, validasi SSRF/redirect/password, dual-gate dev)*
  - `apps/web/src/lib/auth-server.ts`, `apps/web/src/lib/auth-otp-store.ts`, `apps/web/src/lib/auth-client.ts`, `apps/web/src/lib/web-push.ts`
  - `apps/web/src/app/api/auth/{login,register,logout,forgot-password,reset-password,send-otp,verify-otp,google}/route.ts`
  - `apps/web/src/app/api/notifications/{push,subscribe}/route.ts`, `apps/web/src/app/api/realtime/route.ts`
  - `apps/web/src/app/api/{tasks/[id],categories,settings}/route.ts`
  - `apps/web/src/app/api/dev/{reset-db,clean-user}/route.ts`, `apps/server/src/modules/dev/dev.controller.ts`
  - `apps/web/src/app/auth/callback/page.tsx`, `apps/web/src/screens/auth/{GoogleSignInButton,ResetPasswordScreen,RegisterScreen}.tsx`, `apps/web/src/state/focient-store.tsx`
  - `apps/web/next.config.mjs`, `.gitignore`, `apps/web/test/security-hardening.test.ts` *(baru)*
- **Ringkasan Perbaikan P0, P1, dan P2:**
  - **P0 — Reset Password & Anti-Enumeration:** `forgot-password` menerbitkan OTP 6 digit `PASSWORD_RESET` ter-hash dan mengembalikan respons generik `200 OK`; `reset-password` mewajibkan verifikasi OTP tunggal tersebut sebelum mengubah kata sandi.
  - **P0 — Verifikasi Google OAuth & CSRF State:** `POST /api/auth/google` menolak payload `googleUser` mentah dan memverifikasi kriptografis token Supabase Auth (`/auth/v1/user`) atau Google ID Token (`tokeninfo` + `aud`/`iss`/`exp`/`email_verified`); `GET /api/auth/google` menerapkan cookie `state` anti-Login-CSRF dan menghapus fallback auto-login demo; `/auth/callback` memvalidasi target redirect internal.
  - **P0 — Penghapusan Bypass OTP & Kebocoran `devCode`:** Kode OTP magic (`123456`/`512890`/`123123`) dihapus total; memory fallback menyimpan HMAC-SHA256 hash; `devCode` tidak pernah dikirim di luar `NODE_ENV=development`; cooldown 30 detik diterapkan.
  - **P0 — Pembersihan Secret & Pelacakan Git:** `.env`, `packages/database/.env`, `.focient_local_auth_db.json`, dan `apps/web/.focient_local_auth_db.json` dihapus dari Git index (`git rm --cached`), `.gitignore` diperketat, fallback hardcoded `VAPID_PRIVATE_KEY` dihapus, dan penyimpanan token sesi plaintext/kata sandi di `localStorage` & local DB dihentikan.
  - **P0 — Penguncian Web Push & Anti-IDOR/SSRF:** `/api/notifications/push` dan `/api/notifications/subscribe` mewajibkan sesi terautentikasi, mengabaikan `targetUserId`/`guestUserId`, menghapus broadcast publik, serta memvalidasi endpoint HTTPS publik (blokir `localhost`/IP privat) dan path notifikasi internal.
  - **P1 — Cookie `HttpOnly`/`Secure`, OWASP Password Hashing, Rate Limit & Security Headers:** Seluruh cookie `focient_token` kini `httpOnly: true`, `secure` di production, `sameSite: 'lax'`; hashing password ditingkatkan ke PBKDF2-HMAC-SHA512 **210.000 iterasi dengan random salt per pengguna** (+ migrasi transparan saat login, tanpa bypass `'focient_demo_hash'`/`'password123'`); rate limiting aktif di semua rute `/api/auth/*`; `next.config.mjs` menonaktifkan `X-Powered-By` dan memasang CSP, HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, dan `Permissions-Policy`.
  - **P2 — SSE Terautentikasi, Validasi Input & Dual-Gate Dev:** `/api/realtime` mewajibkan sesi aktif, membatasi maksimal 5 stream/pengguna, dan membersihkan timer saat disconnect; panjang kata sandi minimal 8 karakter dan input `tasks/[id]`, `categories`, serta `settings` divalidasi ketat; endpoint `/api/dev/*` (Web & Server) dikunci ganda dengan `NODE_ENV !== 'production'` + opt-in eksplisit `ENABLE_DEV_ENDPOINTS=true` (dan opsional `DEV_ADMIN_SECRET`).

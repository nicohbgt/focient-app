# Changelog — FoCient Website Rework

**Tanggal:** 3 Desember 2026  
**Cakupan:** `@focient/web` (UI, State Management, API Routes, PWA Assets & Testing)  
**Status:** Di-commit & Di-deploy pada Branch `staging`

---

## Ringkasan Eksekutif

Pembaruan hari ini berfokus pada **stabilitas alur inti pengguna**, **validasi waktu 24-jam yang ketat**, **persistensi pengaturan ke database**, **kelengkapan Mobile PWA**, serta **pengaktifan mesin penjadwalan otomatis berbasis *Daily Energy Rhythm*** (`Early Bird`, `Steady Pacer`, `Night Owl`) dan *Adaptive Rescheduling* bebas rasa bersalah.

Total perubahan mencakup **20 berkas dimodifikasi**, **2 modul baru** (`energy-scheduler.ts` & suite test komprehensif), serta **4 aset ikon PWA baru** dengan dimensi piksel presisi.

---

## ✨ Fitur Baru (*Added*)

### 1. Mesin Penjadwalan Otomatis Berbasis *Daily Energy Rhythm*
- **File Baru:** `apps/web/src/lib/energy-scheduler.ts`
- Menambahkan profil ritme energi biologis yang terikat dengan jam kerja aktif dan Jam Tenang (*Quiet Hours*):
  - **Early Bird** (`07:00 – 12:00`): Memprioritaskan tugas fokus tinggi/Top 3 di awal pagi dan mengalokasikan tugas ringan di luar jam puncak.
  - **Steady Pacer** (`09:00 – 15:00`): Menyeimbangkan tugas inti pada jam kerja utama dengan jeda istirahat teratur.
  - **Night Owl** (`18:00 – 00:00`): Mengarahkan tugas fokus berat ke jendela tenang sore/malam hari.
- Menambahkan kalkulasi **Skor Keselarasan Energi (0–100%)** beserta proyeksi skor setelah optimasi.
- Menambahkan `generateEnergyAlignedSchedule(...)` untuk menyusun ulang jadwal harian secara otomatis sesuai gaya penjadwalan (`Structured` vs `Flexible`), menghindari bentrokan jadwal, menghormati Jam Tenang, dan menjaga jeda istirahat antar-tugas.
- Menambahkan `suggestOptimalSlotForTask(...)` untuk rekomendasi slot waktu bebas bentrok 1-klik:
  - Tombol **Auto** pada kartu *Tambah Cepat Tugas Hari Ini* di Dashboard.
  - Tombol **Auto-Atur Jam** pada modal `+ Tambah Tugas`.
  - Tombol **Auto** pada daftar *Backlog Scheduler* di halaman *Rencana Hari Ini*.
- Menambahkan aksi `applyAutoSchedule(...)` di `focient-store.tsx` lengkap dengan dukungan **Undo** pada toast notifikasi dan persistensi batch ke `/api/schedule/rebalance`.

### 2. Aset Ikon Mobile PWA Berukuran Presisi
- **Direktori Baru:** `apps/web/public/icons/`
  - `icon-192x192.png` (`192×192`, `purpose: "any"`)
  - `icon-512x512.png` (`512×512`, `purpose: "any"`)
  - `icon-maskable-192x192.png` (`192×192`, `purpose: "maskable"`, dengan *safe-zone padding*)
  - `icon-maskable-512x512.png` (`512×512`, `purpose: "maskable"`, dengan *safe-zone padding*)
- Memperbarui `apps/web/public/apple-touch-icon.png` (`180×180`) untuk dukungan *Add to Home Screen* di iOS.

### 3. Suite Pengujian Regresi Komprehensif
- **File Baru:** `apps/web/test/rework-dec2026-comprehensive.test.ts`
- Menambahkan 6 skenario pengujian otomatis yang memverifikasi seluruh poin rework (Onboarding Phase 2, parsing/normalisasi waktu 24 jam, validasi Quick-Add Dashboard, persistensi Settings & timeout DB, validasi biner PNG ikon PWA & tautan Settings mobile, serta algoritma *Energy Rhythm Auto-Scheduler*).

---

## 🐛 Perbaikan Bug (*Fixed*)

### 1. Onboarding Phase 2 Kembali Otomatis ke Phase 1
- **Masalah:** Memilih opsi *Daily Energy Rhythm* (`Early Bird`, `Steady Pacer`, `Night Owl`) di Phase 2 menyebabkan halaman langsung terpental kembali ke Onboarding Phase 1.
- **Penyebab:** `handleSetSelectedRhythm` memanggil `authClient.setSession(...)` yang memancarkan event `focient:auth-changed`, lalu `handleAuthChanged` me-reset `onboardingStep` kembali ke `1` bagi pengguna yang belum menyelesaikan onboarding.
- **Solusi:**
  - Menambahkan `authClient.updateStoredUser(...)` di `apps/web/src/lib/auth-client.ts` untuk memperbarui cache `localStorage` secara senyap tanpa memicu event `focient:auth-changed`.
  - Memperbaiki `handleSetSelectedRhythm`, `setQuietHours`, `setWeekStartDay`, `handleAuthChanged`, serta respons asinkron `/api/auth/me` di `apps/web/src/state/focient-store.tsx` agar `onboardingStep` tidak pernah di-reset ke `1` selama user yang sama sedang menjalani onboarding Phase 2–4.

### 2. Input Jam Mulai Rusak (`16:`, `0`, `68:8`, `68:7`) Saat Ketik + Enter
- **Masalah:** Mengetik angka jam mulai lalu menekan `Enter` menghasilkan format waktu rusak seperti `"16:"`, `"20:"`, `"0"`, atau `"68:8"` di *Tambah Cepat Tugas Hari Ini* maupun modal `+ Tambah Tugas`, sehingga tugas gagal tampil dengan benar di lini masa dan melewati deteksi tabrakan jadwal.
- **Solusi:**
  - Menambahkan `isValidTime24(...)` dan `normalizeTime24Input(...)` serta memperketat `parseTime24ToMinutes(...)` di `apps/web/src/lib/date-utils.ts` (menormalisasi `"16:"` → `"16:00"`, `"0"` → `"00:00"`, `"1430"` → `"14:30"`, dan menolak nilai di luar rentang `00:00–23:59` seperti `"68:8"` / `"24:00"` / `"12:75"`).
  - Merombak `apps/web/src/components/primitive/TimePicker24.tsx` menggunakan buffer lokal `draftInput`, handler `onKeyDown` (`Enter`/`Escape`), validasi batas jam/menit secara langsung, dan pencegahan pengiriman string tidak valid ke state parent.
  - Menerapkan validasi waktu 24 jam yang ketat di `DashboardScreen.tsx`, `AddTaskModal.tsx`, `Step4TaskScreen.tsx`, dan `addTask` pada `focient-store.tsx`.

### 3. Tambah Cepat Tugas di Dashboard Tidak Memunculkan Peringatan & Mengosongkan Form Saat Jam Mulai Kosong
- **Masalah:** Jika pengguna lupa mengisi kolom *Jam Mulai* di Dashboard, sistem tidak menampilkan pesan peringatan dan langsung mereset seluruh kolom yang sudah diisi.
- **Solusi:**
  - Menambahkan validasi wajib `quickStartHour` beserta format 24 jam, pengecekan *Quiet Hours*, dan deteksi tabrakan jadwal (lengkap dengan tombol saran waktu 1-klik) pada `handleQuickAdd` di `apps/web/src/screens/dashboard/DashboardScreen.tsx`.
  - Mengubah `addTask` di `focient-store.tsx` agar mengembalikan nilai `boolean` (`true` jika tersimpan, `false` jika ditolak); form pada Dashboard, `AddTaskModal`, dan `Step4TaskScreen` kini hanya di-reset apabila `addTask` berhasil.

### 4. Perubahan Pengaturan (*Settings*) Tidak Tersimpan
- **Masalah:** Perubahan profil, ritme energi, jam kerja, jeda istirahat, *quiet hours*, dan preferensi notifikasi di halaman Pengaturan tidak tersimpan permanen.
- **Penyebab:** Timeout `safePrismaQuery` pada `/api/settings` dan `auth-server.ts` terlalu pendek (`350ms`) untuk koneksi PostgreSQL remote sehingga query `UPDATE` gagal diam-diam; nilai `restTimePerTask = 0` diabaikan karena pengecekan truthy; serta `/api/auth/me` dan `/api/settings` belum mengembalikan seluruh field preferensi secara konsisten.
- **Solusi:**
  - Menaikkan timeout resilient database dari `350ms` ke `5000ms` pada `apps/web/src/lib/auth-server.ts`, `apps/web/src/app/api/settings/route.ts`, dan `apps/web/src/app/api/tasks/route.ts`.
  - Memastikan `/api/settings` (`GET` & `PUT`) dan `/api/auth/me` menyinkronkan `workingRhythm`, `schedulingStyle`, `startWorkTime`/`endWorkTime`, `restTimePerTask` (termasuk `0`), `quietHourStart`/`End`, `weekStartDay`, `avatarUrl`, `provider`, dan `notificationPreference`.
  - Memperbarui `apps/web/src/screens/settings/SettingsScreen.tsx` untuk memverifikasi hasil `updateSettings(...)` (menampilkan status error bila gagal), menambahkan tombol eksplisit **Simpan / Save** di header Pengaturan, serta menyertakan header `Authorization` pada operasi tambah/hapus kategori.

### 5. Mobile PWA Tanpa Akses Settings & Tanpa App Icon
- **Masalah:** Setelah di-install sebagai PWA di perangkat mobile, tidak tersedia akses menu Pengaturan dan ikon aplikasi tidak tampil.
- **Solusi:**
  - Menambahkan akses langsung `<Link href="/settings">` di **Mobile Top Header** (ikon gear + avatar) dan tab **Setelan / Settings** di **Mobile Bottom Navigation Bar** pada `MainAppShell.tsx` dan `AppNavigation.tsx`.
  - Menghubungkan `safeNavigate(...)` dengan `useRouter().push(...)` melalui `registerRouteNavigator` di `MainAppShell.tsx` agar setiap tombol navigasi (termasuk avatar, kartu Dashboard, dan Notification Center) benar-benar berpindah rute di Next.js App Router.
  - Memperbaiki `apps/web/public/manifest.json` (`id`, `scope`, pemisahan `purpose: "any"` dan `purpose: "maskable"`, serta referensi ikon presisi `192×192` dan `512×512`), metadata PWA di `apps/web/src/app/layout.tsx`, dan precache ikon + `fetch` handler di `apps/web/public/sw.js`.

---

## 🔄 Peningkatan (*Changed*)

- **Halaman Rencana Hari Ini (`TodayPlanScreen.tsx`):**
  - Panel *Smart Rebalancer* ditingkatkan menjadi **Mesin Penjadwalan Ritme Energi & Rescheduling** yang selalu menampilkan ritme aktif, gaya jadwal, skor keselarasan energi (`sekarang → proyeksi`), daftar pratinjau pergeseran jadwal beserta alasannya, serta tombol 1-klik **Generate & Terapkan Jadwal Otomatis**.
  - Menampilkan jam mulai (`HH:mm`) langsung pada setiap item tugas di daftar *Rencana Fokus Hari Ini*.
  - Menambahkan tombol **Auto** di samping **Atur Waktu** pada setiap item *Backlog*.
- **Dashboard (`DashboardScreen.tsx`):**
  - Kartu *Ritme Energi Kognitif* kini menampilkan **Jam Puncak Fokus**, **Persentase Keselarasan Energi**, serta tombol 1-klik untuk mengoptimalkan jadwal.
  - Banner peringatan jadwal kini mendeteksi bentrokan jadwal, kelebihan kapasitas, maupun ketidakcocokan ritme energi dengan tombol **Auto-Rapikan Sekarang**.
  - Perhitungan lini masa menggunakan `parseTime24ToMinutes` agar kebal terhadap data waktu lama yang tidak valid.
- **API Rebalance (`apps/web/src/app/api/schedule/rebalance/route.ts`):**
  - Mendukung pembaruan batch `updates: Array<{ id, startHourDisplay, dateDisplay }>` dengan validasi `isValidTime24` dan persistensi ke local store maupun PostgreSQL (`5000ms` timeout).

---

## 🧪 Hasil Verifikasi Full-Stack

Seluruh rangkaian pengujian lokal lulus **100%** tanpa error:

| Tahap Pengujian | Perintah | Hasil |
|---|---|---|
| Typecheck Monorepo (5 paket) | `npm run typecheck` | ✅ **5/5 lulus** (0 error) |
| Web Unit & Integration Tests | `npm run test:web` | ✅ **161/161 lulus** (0 fail) |
| Server, Engine & API Tests | `npm run test:server` | ✅ **96 tes, 0 fail** |
| Design Tokens & WCAG AAA | `npm run test:tokens` | ✅ **16/16 lulus** |
| Production Build (Monorepo) | `npm run build` | ✅ **Berhasil (28/28 routes)** |
| Core Engine Coverage | `npm run test:coverage` | ✅ **90.96% line / 84.54% branch** |
| End-to-End Smoke Test | `npm run smoke` | ✅ **0 errors (`/health` UP)** |

---

## 📂 Daftar Berkas yang Diubah & Ditambahkan

### Berkas Baru
- `apps/web/src/lib/energy-scheduler.ts`
- `apps/web/test/rework-dec2026-comprehensive.test.ts`
- `apps/web/public/icons/icon-192x192.png`
- `apps/web/public/icons/icon-512x512.png`
- `apps/web/public/icons/icon-maskable-192x192.png`
- `apps/web/public/icons/icon-maskable-512x512.png`
- `docs/changelog-2026-12-03.md`

### Berkas Dimodifikasi
- `apps/web/public/apple-touch-icon.png`
- `apps/web/public/manifest.json`
- `apps/web/public/sw.js`
- `apps/web/src/app/layout.tsx`
- `apps/web/src/app/api/auth/me/route.ts`
- `apps/web/src/app/api/schedule/rebalance/route.ts`
- `apps/web/src/app/api/settings/route.ts`
- `apps/web/src/app/api/tasks/route.ts`
- `apps/web/src/components/primitive/TimePicker24.tsx`
- `apps/web/src/lib/auth-client.ts`
- `apps/web/src/lib/auth-server.ts`
- `apps/web/src/lib/date-utils.ts`
- `apps/web/src/screens/components/AppNavigation.tsx`
- `apps/web/src/screens/components/MainAppShell.tsx`
- `apps/web/src/screens/dashboard/DashboardScreen.tsx`
- `apps/web/src/screens/onboarding/Step4TaskScreen.tsx`
- `apps/web/src/screens/plan/TodayPlanScreen.tsx`
- `apps/web/src/screens/settings/SettingsScreen.tsx`
- `apps/web/src/screens/tasks/AddTaskModal.tsx`
- `apps/web/src/state/focient-store.tsx`

---

## 🚀 Catatan Pengujian Localhost

```bash
npm run dev --prefix apps/web
```

- Buka `http://localhost:3000` untuk menguji seluruh alur secara langsung.
- Untuk memverifikasi ikon & manifest PWA pada perangkat yang sebelumnya sudah pernah memasang FoCient, lakukan *Unregister* Service Worker lama (Chrome DevTools → **Application** → **Service Workers**) lalu *install* ulang PWA.

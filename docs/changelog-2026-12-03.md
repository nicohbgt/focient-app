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

---

## 🛠️ Revisi 2 (3 Desember 2026 — Pasca Uji Staging)

Berdasarkan hasil pengujian langsung pada branch `staging`, dilakukan perbaikan lanjutan pada **3 area utama** berikut lengkap dengan mekanisme teknisnya:

### 1. Penegakan Kuota Ketat Top 3 Priorities (Mengatasi Anomali 5 Task "Top 3 Focus")
- **Bagian yang Diubah:**
  - **File Baru:** `apps/web/src/lib/top3-priority.ts`
  - **Dimodifikasi:**
    - `apps/web/src/screens/plan/TodayPlanScreen.tsx`
    - `apps/web/src/screens/dashboard/DashboardScreen.tsx`
    - `apps/web/src/state/focient-store.tsx` (`addTask` & `updateTask`)
- **Penyebab Anomali:**
  - Sebelumnya, `TodayPlanScreen.tsx` menampilkan badge `"Top 3 Focus"` hanya dengan cek `task.priority === 'top3'` tanpa batas maksimal 3 dan tanpa menjalankan algoritma pemeringkatan prioritas. Ketika terdapat 3 tugas contoh + 2 tugas baru berintensitas `High`, seluruh 5 tugas sekaligus mendapatkan border biru dan label `"Top 3 Focus"`.
- **Mekanisme Baru (*FoCient Algoritma 4 — Resolusi Top 3 Priorities*):**
  1. **Filter Aktif:** Hanya mengevaluasi tugas non-backlog yang belum selesai (`!isBacklog && status !== 'completed'`).
  2. **Urutan Presedensi Deterministik (`compareTop3Precedence`):**
     - **Tingkat 1:** Pin prioritas eksplisit (`top3` > `normal` > `low`).
     - **Tingkat 2:** Kategori *Deep Focus* / beban kognitif tinggi (`Fokus`, `Focus`, `Coding`, `Refactoring`, `Proyek`, `Strategi`, dsb. atau `focusType === 'High' | 'Deep Focus'`).
     - **Tingkat 3:** Tingkat energi (`high` > `medium` > `low`).
     - **Tingkat 4:** Durasi pengerjaan terbesar (*high cognitive effort*).
     - **Tingkat 5:** Jam mulai paling awal (`parseTime24ToMinutes`), diikuti urutan alfabetis judul.
  3. **Hard Cap Maksimal 3 (`MAX_TOP_3_TASKS = 3`):**
     - `resolveTop3Tasks(...)` dan `selectTop3TaskIds(...)` selalu memotong hasil ke **maksimal 3 tugas** (`#1`, `#2`, `#3`) pada *Dashboard* maupun *Rencana Hari Ini*.
     - Pada saat penambahan/pembaruan tugas di `focient-store.tsx`, `enforceTop3QuotaForDate(...)` otomatis menurunkan tugas ke-4 dan seterusnya yang berlabel `top3` di hari yang sama menjadi `normal` secara tenang tanpa mengganggu tugas utama.

### 2. Kontrol Simpan Manual di Pengaturan + Peringatan Perubahan Belum Disimpan (Mengatasi Error "Belum Tersimpan" & Redundansi Autosave)
- **Bagian yang Diubah:**
  - `apps/web/src/screens/settings/SettingsScreen.tsx`
  - `apps/web/src/state/focient-store.tsx` (`updateSettings`)
  - `apps/web/src/app/api/settings/route.ts` (`PUT`)
- **Penyebab Masalah:**
  - Pada sesi tamu (*Guest / Demo*) atau token lokal fallback (`focient_token_...`), permintaan `PUT /api/settings` menerima `401 Unauthorized` karena sesi tamu tidak ada di tabel `sessions` PostgreSQL, sehingga `updateSettings` selalu mengembalikan `false` dan memunculkan label `"Belum tersimpan"`.
  - Selain itu, mekanisme `scheduleAutoSave` otomatis berjalan bersamaan dengan tombol `Simpan`, menimbulkan redundansi dan menghilangkan kendali pengguna untuk meninjau perubahan sebelum menyimpan.
- **Mekanisme Baru (Explicit User-Controlled Save + Multi-Layer Unsaved Warning):**
  1. **Penghapusan Autosave Redundan:** Mengubah field apa pun di Pengaturan (profil, ritme energi, jam kerja, jam tenang, jeda istirahat, awal pekan, atau toggle notifikasi) kini **hanya mengubah state lokal** tanpa mengirim request `PUT` otomatis di latar belakang.
  2. **Deteksi Perubahan (*Dirty Tracking*):** Membandingkan snapshot form terkini (`getSettingsSnapshot`) terhadap `lastSavedSnapshotRef`. Jika berbeda, `hasUnsavedChanges` aktif (`true`).
  3. **Peringatan Berlapis Ketika Belum Disimpan:**
     - **Badge Header:** Menampilkan status amber `"Perubahan belum disimpan"` + tombol **Batalkan** (mengembalikan seluruh input ke snapshot terakhir tersimpan via `handleDiscardChanges`) + tombol utama **Simpan Perubahan**.
     - **Banner Peringatan Empatik:** Banner amber di bawah header yang mengingatkan pengguna untuk menyimpan perubahan sebelum meninggalkan halaman.
     - **In-App Navigation Guard:** Terhubung dengan `setDraftContext({ isDirty: hasUnsavedChanges, ... })` sehingga saat pengguna berpindah tab menu, muncul dialog konfirmasi *ContextPreservationDialog* (*Simpan & Lanjutkan* / *Abaikan* / *Batal*).
     - **Browser Unload Guard:** Event `beforeunload` aktif saat `hasUnsavedChanges === true` agar tab tidak tertutup tanpa peringatan.
  4. **Sinkronisasi Andal Lintas Sesi:**
     - Untuk sesi **Guest / lokal fallback**, `updateSettings` menyimpan penuh ke state + `localStorage` (`authClient.updateStoredUser`) dan mengembalikan `true` tanpa false error `"Belum tersimpan"`.
     - Untuk akun **PostgreSQL (Credentials / Google SSO)**, `PUT /api/settings` memperbarui berdasarkan `user.id` dengan fallback otomatis ke `email` bila ID sesi berbeda, memastikan data tersimpan permanen di database.

### 3. Penghapusan Ikon Dekoratif pada Tombol & Komponen Hasil Refactoring
- **Bagian yang Diubah:**
  - `apps/web/src/screens/plan/TodayPlanScreen.tsx`
  - `apps/web/src/screens/dashboard/DashboardScreen.tsx`
  - `apps/web/src/screens/settings/SettingsScreen.tsx`
- **Detail Pembersihan UI:**
  - Memperbaiki duplikasi `+ + Tambah` pada header *Rencana Fokus Hari Ini* (menghapus `<PlusIcon />` dekoratif sehingga hanya tampil teks bersih `+ Tambah`).
  - Menghapus ikon dekoratif `<SparklesIcon />`, `<RotateCcwIcon />`, `<ClockIcon />`, dan `<PlusIcon />` dari tombol *Auto*, *Generate & Terapkan Jadwal Otomatis*, *Seimbangkan Jadwal*, *Buat Rencana Pertama*, metadata jam tugas, dan kotak header *Mesin Penjadwalan Ritme Energi* di `TodayPlanScreen.tsx`.
  - Menghapus ikon dekoratif `<SparklesIcon />`, `<AlertTriangleIcon />`, dan `<ClockIcon />` dari tombol *Auto*, *Auto-Rapikan Sekarang*, *Optimalkan Tugas*, kartu peringatan jadwal, dan metadata Top 3 di `DashboardScreen.tsx`.
  - Menghapus ikon dekoratif pada tab sub-menu Pengaturan (`TargetIcon`, `ActivityIcon`, `TagIcon`, `BellIcon`, `CheckCircleIcon`), kartu pilihan ritme (`SunIcon`, `MoonIcon`), dan tombol uji push di `SettingsScreen.tsx`, sambil tetap mempertahankan ikon fungsional (`TrashIcon` untuk hapus kategori, `CheckIcon` untuk checkbox tugas, serta ikon navigasi utama).

### 4. Verifikasi Pasca Revisi 2
| Pengujian | Status | Ringkasan |
| --- | --- | --- |
| `npm run typecheck` | Lulus | 5/5 paket (`@focient/web`, `@focient/server`, `@focient/contracts`, `@focient/database`, `@focient/ui-tokens`) tanpa error |
| `npm run test:web` | Lulus | **163/163** skenario lolos (termasuk unit test anomali 5 tugas Top 3 -> tepat 3 tugas, kontrol manual Simpan Pengaturan & peringatan unsaved, serta audit penghapusan ikon dekoratif) |
| `npm run test:server` | Lulus | **88/88** tes tereksekusi lolos (0 gagal; 8 tes integrasi PostgreSQL di-skip karena lokal tanpa `DATABASE_URL`) |
| `npm run build` | Lulus | Build produksi Next.js 16 + Server TypeScript + Prisma Client sukses tanpa error |
| `npm run smoke` | Lulus | Verifikasi artefak build, guardrail bebas rasa bersalah, dan boot server `/health` (`status: UP`) lolos |

---

## Revisi 3 (3 Desember 2026 — Refactoring UX Writing, Konsistensi Bahasa & Penghapusan Banner Redundan)

### 1. Penghapusan Kartu Peringatan Redundan di Pengaturan
- **Bagian yang Diubah:** `apps/web/src/screens/settings/SettingsScreen.tsx`
- **Perubahan:**
  - Menghapus kartu/banner amber di bawah header *Pengaturan Ruang Kerja* (`"Kamu memiliki perubahan pengaturan yang belum disimpan..."` + tombol `Batalkan` & `Simpan Sekarang`) karena redundan dengan header *Pengaturan Ruang Kerja* yang sudah menampilkan badge amber `Perubahan belum disimpan`, tombol `Batalkan`, dan tombol utama `Simpan Perubahan`.
  - Perlindungan navigasi lintas halaman (`ContextPreservationDialog` via `setDraftContext`) dan peringatan tutup/muat ulang tab (`beforeunload`) tetap aktif penuh.

### 2. Standarisasi UX Writing, Tata Bahasa & Konsistensi Istilah Lintas Aplikasi
- **Prinsip Utama yang Diterapkan:**
  1. **Sapaan Tunggal Konsisten (`Anda`):** Menyeragamkan seluruh sapaan Bahasa Indonesia dari campuran informal (`kamu`, `-mu`, `biar`, `kasih tahu`, `yuk`, `dulu ya`, `bikin`) menjadi **`Anda`** yang hangat, tenang, sopan, dan profesional di seluruh alur aplikasi (Landing Page, Autentikasi, Onboarding 1–5, Beranda, Rencana Hari Ini, Daftar Tugas, Modal Tugas, Refleksi, Penyesuaian Jadwal, Notifikasi, dan Pengaturan).
  2. **Penghapusan Bahasa Campur (*Gado-Gado*) & Penyesuaian KBBI/PUEBI:**
     - `Lini Masa Hari Ini` -> `Linimasa Hari Ini` (KBBI baku, selaras dengan kamus i18n).
     - `Setelan` (bottom nav mobile) -> `Pengaturan` (seragam dengan sidebar dan header).
     - `Pusat Pemberitahuan` -> `Notifikasi` (seragam dengan tab Pengaturan & header panel).
     - `Generate & Terapkan Jadwal Otomatis` -> `Terapkan Jadwal Otomatis`; `Auto` -> `Otomatis`; `Auto-Rapikan Sekarang` -> `Rapikan Otomatis`; `Auto-Atur Jam` -> `Atur Jam Otomatis`.
     - Satuan waktu terlokalisasi penuh: `min / task` -> `menit / tugas` (ID), `h` / `d lalu` -> `jam lalu` / `hari lalu` (ID), `10m Buffer` / `None` -> `10 menit` / `Tidak ada` (ID), serta badge intensitas `High`/`Medium`/`Low` di Beranda dan Rencana Hari Ini diterjemahkan konsisten ke `Tinggi`/`Sedang`/`Rendah`.
     - Menghapus pleonasme `Tugas Berulang (Repetitif)` -> `Tugas Berulang` dan `Jam Tenang (Quiet Hours)` -> `Jam Tenang`.
  3. **Perbaikan Tata Bahasa Inggris & Konteks Dialog:**
     - Memperbaiki typo `Occupancy / Role` -> `Occupation / Role` di Pengaturan.
     - Memperbaiki frasa kaku: `Input in here!` -> `Enter task name...`, `Keep The Schedule` -> `Keep Current Schedule`, `Your Planning` -> `Today's Plan`, `Today Workload` -> `Today's Workload`, `Need to Rest After Task` -> `Rest Buffer After Task`.
     - Menyesuaikan teks `ContextPreservationDialog` pada `apps/web/src/components/i18n/copywriting.ts` agar bersifat netral konteks (`Perubahan Belum Tersimpan` / `Unsaved Changes`) sehingga tepat saat dipicu baik dari Pengaturan maupun Rencana.
  4. **Bahasa Empatik Bebas Rasa Bersalah (*Guilt-Free*):**
     - Mengganti istilah bernuansa hukuman/teknis (`Gagal sinkronisasi`, `Gagal menambah kategori`, `buffer istirahat tanpa penalti`, `Algoritma Ripple Shift`) menjadi bahasa yang tenang dan suportif (`Belum tersinkronisasi, silakan simpan ulang`, `Kategori belum dapat ditambahkan`, `jeda istirahat tanpa rasa bersalah`, `Sistem penyesuaian adaptif`).




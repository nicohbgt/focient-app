# Audit Sistem FoCient

Tanggal audit: 3 Desember 2026 (Asia/Jakarta)  
Basis audit: pembacaan source code, konfigurasi, migration, pipeline CI, dan build lokal. Audit ini tidak mencakup penetration test, deployment produksi, maupun pemeriksaan secret yang tersimpan di luar repository.

## Ringkasan objektif

FoCient sudah berupa monorepo fungsional untuk manajemen fokus dan penjadwalan tugas: aplikasi web, API Express, aplikasi Flutter, PostgreSQL/Prisma, Redis/BullMQ, autentikasi, notifikasi, dan CI/CD sudah tersedia. Build monorepo lokal selesai sukses pada audit ini.

Namun sistem belum layak dianggap siap produksi. Risiko paling serius berada pada implementasi Google sign-in di aplikasi web: endpoint menerima identitas Google yang dapat dikirim atau didekode tanpa verifikasi kriptografis. Selain itu, adanya dua backend yang menangani domain yang sama, fallback file lokal pada web, serta fallback Redis/memori membuat perilaku produksi dapat berbeda antar-instance.

## 1. Technology stack

| Lapisan | Teknologi | Peran saat ini |
| --- | --- | --- |
| Monorepo | npm workspaces, Turborepo, Node.js 18+ | Mengelola `apps/*` dan `packages/*`, serta menjalankan build/test lintas proyek. |
| Web | Next.js 16.4, React 18, TypeScript, Tailwind CSS, React Query, Zustand, Framer Motion | Aplikasi web App Router, halaman publik, autentikasi, dashboard, task, planning, insight, pengaturan, dan sejumlah API Route. |
| API terpisah | Express 4, TypeScript, Zod, Helmet, CORS, express-rate-limit | API domain untuk auth, task, category, schedule, insight, notification, health, dan dev utility. |
| Mobile | Flutter/Dart, Riverpod, Drift/SQLite, Workmanager, local notifications, Google Sign-In | Klien Android/iOS dengan state management, cache/pending mutation lokal, task, dashboard, plan, onboarding, dan autentikasi. |
| Kontrak & desain | `@focient/contracts`, `@focient/ui-tokens` | DTO/validasi bersama serta token UI yang digenerasikan untuk web dan Flutter. |
| Data | PostgreSQL 16, Prisma 6, migration versioned | Penyimpanan user, sesi, task, kategori, schedule, kapasitas, notifikasi, audit reschedule, dan device token. |
| Cache & pekerjaan asinkron | Redis 7, ioredis, BullMQ | Cache dan queue pekerjaan background; memiliki fallback in-memory ketika Redis tidak tersedia. |
| Auth | Password bcrypt/JWT/refresh token/OTP; Supabase JS; Google OAuth/Google Auth Library | Registrasi dan login kredensial, OTP reset, Google sign-in, sesi, dan onboarding. Implementasinya belum konsisten antar backend. |
| Notifikasi & observability | Web Push, Flutter Local Notifications, Vercel Analytics; env Sentry/PostHog | Subscription push dan notifikasi perangkat tersedia; telemetri eksternal baru dikonfigurasi melalui environment. |
| Operasional | Docker Compose, Dockerfile web/server, GitHub Actions | Menjalankan PostgreSQL, Redis, web, server; CI menguji migration, build, test, Flutter, dan Docker image. |

### Struktur dan kepemilikan komponen

```text
Browser ──► Next.js web ──► Next API Routes ──► Prisma ──► PostgreSQL
                 │                 │
                 │                 └── file-backed local fallback (saat DB tidak tersedia)
                 └──► Express API ──► Prisma ──► PostgreSQL
                                      └── Redis / BullMQ

Flutter ──► Express API ──► PostgreSQL / Redis
    └── cache SQLite + antrean perubahan lokal
```

Catatan utama: web tidak hanya menjadi UI. Ia juga mempunyai API Route dan akses Prisma sendiri, sementara Express menangani use case yang sangat mirip. Ini adalah sumber risiko konsistensi terbesar pada arsitektur saat ini.

## 2. Workflow use case yang tersedia

| Use case | Alur yang diimplementasikan | Catatan audit |
| --- | --- | --- |
| Landing dan edukasi | Pengunjung membuka `/`, `/about`, atau `/guidance`, lalu menuju login/registrasi. | Halaman marketing tersedia dan berhasil dibangun sebagai static route. |
| Registrasi kredensial | User mengirim data registrasi → API membuat user/sesi atau mengirim OTP → user verifikasi OTP → sesi dibuat → diarahkan ke onboarding. | Implementasi tersedia pada Next API dan Express; perlu dipilih satu jalur otoritatif. |
| Login, logout, dan pemulihan password | Login memvalidasi password dan membuat sesi; forgot/reset password memakai OTP; logout mencabut/menghapus sesi. | Cookie token web dibuat `httpOnly: false`, sehingga token dapat dibaca JavaScript. |
| Google sign-in | Web melakukan callback Supabase/Google → mencoba sinkronisasi user melalui `/api/auth/google` → menyimpan sesi FoCient → onboarding atau dashboard. Express juga menyediakan `/auth/google`. | Jalur web memiliki kelemahan verifikasi identitas yang kritis; lihat temuan B-01. |
| Onboarding | User memilih profil/rhythm/kapasitas kerja → profil disimpan → flag onboarding selesai → dashboard. | Tersedia di web, Express, dan Flutter. |
| Manajemen task | User melihat daftar/detail, membuat, mengubah, menyelesaikan, atau menghapus task; dapat memberi kategori, durasi, energi, prioritas, jadwal, backlog, dan recurrence. | Tersedia pada web, Express, Flutter. Model mobile tidak mendukung seluruh status database. |
| Today plan dan rescheduling | Engine menyusun plan harian/mingguan berdasar kapasitas, schedule, task, dan backlog → user dapat rebalance atau menjadwalkan backlog. | Endpoint schedule mencakup plan, weekly, triggers, capacity, rebalance, dan export ICS. |
| Insight | Dashboard/insight meminta ringkasan daily, weekly, metrics, atau weekly summary. | Endpoint Express tersedia; halaman web dan repository mobile tersedia. |
| Kategori dan pengaturan | User mengelola kategori, profil, jam kerja, preferensi notifikasi, dan avatar/provider. | Tersedia melalui API web dan/atau Express. Pastikan aturan validasi sama. |
| Notifikasi | Browser/device berlangganan push → token/subscription disimpan → preference dan status dibaca/diubah. | Infrastruktur ada, tetapi delivery end-to-end terhadap provider produksi belum dibuktikan oleh audit ini. |
| Offline mobile | Perubahan task dicache lokal; bila request gagal, mutation disimpan; ketika aplikasi dibuka, mutation dikirim berurutan lalu task direfresh. | Tidak ada idempotency key atau conflict resolution yang terlihat. |
| Operasional | CI menyiapkan PostgreSQL/Redis, menjalankan migration, build, test, coverage, smoke test, Flutter analyze/test, lalu build image Docker. | Konfigurasi CI cukup luas, tetapi scan kerentanan dibuat non-blocking. |

## 3. Potensi bug dan kerentanan

| ID | Prioritas | Temuan dan kondisi pemicu | Dampak | Perbaikan yang diperlukan |
| --- | --- | --- | --- | --- |
| B-01 | Kritis | `POST /api/auth/google` menerima `googleUser` dari client. Jika ada `credential`, payload JWT hanya di-*decode*, tidak diverifikasi signature, issuer, audience, expiry, maupun email_verified. Callback juga mengirim profil tanpa credential ke endpoint ini. | Penyerang berpotensi mengirim email korban dan memperoleh sesi FoCient sebagai korban. | Hapus jalur `googleUser` tak-terverifikasi. Verifikasi ID token di server memakai Google Auth Library atau lakukan PKCE code exchange server-side; cek issuer, audience, expiry, dan `email_verified`. |
| B-02 | Kritis | Saat Google credential tidak dikonfigurasi, `GET /api/auth/google` membuat/memasuki akun tetap `google.member@focient.dev`. Tidak ada guard `NODE_ENV !== production`. | Deployment produksi yang salah konfigurasi dapat membuka akun demo bersama. | Nonaktifkan endpoint/fallback ini di production dan fail closed bila konfigurasi OAuth tidak lengkap. |
| B-03 | Tinggi | Token sesi ditaruh dalam cookie dengan `httpOnly: false` pada login, register, verifikasi OTP, dan Google auth. | XSS dapat membaca dan mengekstrak token sesi. | Gunakan cookie `HttpOnly`, `Secure`, `SameSite` yang sesuai; hentikan penyimpanan token yang dapat diakses JavaScript; tambahkan proteksi CSRF sesuai desain cookie. |
| B-04 | Tinggi | Web API Route dan Express API sama-sama melakukan auth, task, kategori, schedule, notifikasi, dan onboarding, namun menggunakan jalur serta fallback berbeda. | Perilaku, otorisasi, schema, dan perbaikan bug dapat berbeda untuk web vs mobile. | Tetapkan Express atau BFF Next sebagai satu API otoritatif. Jadikan lapisan lain proxy tipis atau hapus duplikasi setelah migrasi bertahap. |
| B-05 | Tinggi | Next web memakai file `.focient_local_auth_db.json` sebagai fallback saat `DATABASE_URL` tidak ada/operasi gagal; file dapat berada pada filesystem runtime dan beberapa path dicoba. | Data/sesi tidak konsisten antar pod/serverless instance, rawan hilang saat restart, dan tidak cocok untuk produksi. | Batasi fallback ini hanya `development/test`; pada production gunakan database terkelola dan kembalikan error terkontrol bila DB gagal. |
| B-06 | Tinggi | Redis dan BullMQ jatuh ke cache/queue in-memory ketika Redis tidak ada/offline. | Cache, rate limit, OTP, atau job dapat berbeda antar instance dan job hilang saat restart. | Di production fail readiness bila Redis wajib; beri mode degraded eksplisit dan observability, bukan fallback diam-diam. |
| B-07 | Tinggi | Status database `NEEDS_ADJUSTMENT` tidak ada pada enum mobile. Mapper mobile mengubah status tak dikenal menjadi `todo`, dan serialisasi tidak pernah mengirimkannya. | Task yang perlu penyesuaian akan tampil sebagai todo/kehilangan status ketika disimpan dari mobile. | Tambahkan status tersebut pada model/mapper/UI mobile dan uji compatibility contract lintas client. |
| B-08 | Sedang | Sinkronisasi offline mobile mengirim ulang create/update/delete tanpa idempotency key maupun konflik versi. | Retry setelah timeout dapat membuat task duplikat atau menimpa perubahan yang dibuat di web/perangkat lain. | Tambahkan client mutation ID, idempotency table/key, `updatedAt`/version optimistic locking, serta UI resolusi konflik. |
| B-09 | Sedang | Saat provider email tidak dikonfigurasi, OTP dicetak penuh ke console dan respons tetap menyatakan sukses dengan provider `sandbox`. | OTP berpotensi bocor ke log dan pengguna mengira email sudah terkirim padahal tidak. | Izinkan sandbox hanya development/test; production harus gagal jelas bila provider tidak tersedia, serta redaksi kode OTP dari log. |
| B-10 | Sedang | Android memakai `com.example.focient_mobile` dan release masih ditandatangani debug key. | Tidak dapat didistribusikan aman; identitas aplikasi bentrok dan signing key tidak layak produksi. | Ganti application ID, gunakan keystore/release signing di secret CI, aktifkan integrity/backup policy sesuai kebutuhan. |
| B-11 | Sedang | Docker Compose tidak menjalankan Prisma migration otomatis, sedangkan server dijalankan langsung dengan `node .../main.js`. | Deploy baru dapat berjalan dengan skema database lama atau gagal runtime. | Jalankan migration sebagai job release/init step yang eksplisit dan terpantau sebelum aplikasi menerima traffic. |
| B-12 | Sedang | CI menjalankan `npm audit` dengan `|| true`; failure keamanan tidak menggagalkan pipeline. | Kerentanan kritis/tinggi bisa lolos merge tanpa persetujuan eksplisit. | Tetapkan severity/policy yang memblokir merge, gunakan allowlist beralasan dengan expiry, dan kirim hasil ke tracking keamanan. |
| B-13 | Rendah–sedang | `postinstall` root menjalankan `prisma generate ... || true`. | Kegagalan generate dapat tersembunyi dan baru muncul sebagai error runtime/build lain. | Hapus `|| true` untuk CI/production; bila fallback diperlukan, batasi ke command development terpisah. |
| B-14 | Rendah | Next 16 memberi peringatan bahwa React 18 akan tidak didukung pada Next 17. | Upgrade framework nanti lebih berisiko bila ditunda. | Rencanakan upgrade ke React 19, jalankan visual/E2E regression suite. |

## 4. Concern yang perlu diperhatikan

### P0 — harus diselesaikan sebelum produksi

1. Tutup B-01 dan B-02: verifikasi Google OAuth sepenuhnya di server serta hapus akun/fallback Google demo pada production.
2. Tutup B-03 dan B-05: ubah sesi web menjadi cookie aman dan nonaktifkan file database fallback pada production.
3. Tentukan satu backend otoritatif (B-04), termasuk satu model autentikasi, satu policy otorisasi, dan satu sumber kebenaran untuk task/schedule.
4. Jadikan PostgreSQL dan Redis dependency produksi yang dipantau, dengan migration dan readiness check sebagai release gate.

### P1 — kualitas dan keandalan sebelum beta publik

1. Selesaikan parity kontrak web–server–mobile, terutama status task, recurrence, timezone, dan bentuk error API.
2. Tambahkan idempotency, optimistic concurrency, dan conflict handling untuk offline sync.
3. Hentikan log OTP dan pastikan provider email, push, Google OAuth, dan callback URL diuji pada staging.
4. Perbaiki mobile signing/application ID serta buat build release yang dapat direproduksi dari CI.
5. Ubah audit dependency menjadi gate CI dan tambah SAST/secret scanning.

### P2 — maintainability dan operasional

1. Konsolidasikan rute autentikasi yang kini tersebar (`/(auth)` dan `/auth/*`) serta dokumentasikan canonical URL.
2. Tambahkan OpenAPI/contract tests agar Next API, Express, dan Flutter tidak drift.
3. Tambah telemetry produksi: structured log, error tracking aktif, health/readiness, metrik queue/DB/OTP/push, dan alert.
4. Rencanakan upgrade React 19 sebelum migrasi Next.js berikutnya.

## Bukti verifikasi pada audit ini

| Pemeriksaan | Hasil | Batasan |
| --- | --- | --- |
| `npm run build` | Lulus: 4 task sukses; Next menghasilkan 28 halaman/rute dan build Express/Prisma/contracts sukses. | Build tidak membuktikan auth atau integrasi eksternal aman. |
| Struktur database | Lima migration Prisma ditemukan, termasuk recurring task dan avatar/provider. | Tidak mengecek isi database produksi. |
| CI | Workflow mencakup migration, typecheck, build, server/web/mobile test, smoke, Docker. | Audit ini tidak mengambil status run GitHub Actions terbaru. |
| Runtime layanan | Tidak dijalankan terhadap PostgreSQL, Redis, provider email, Google OAuth, ataupun push provider. | End-to-end dan performance belum dapat dinyatakan lulus. |

## Kesimpulan

Implementasi fitur inti sudah luas dan buildable, sehingga FoCient telah melampaui prototipe UI. Akan tetapi, kualitas arsitektur dan security boundary belum konsisten untuk produksi. Fokus perbaikan harus dimulai dari autentikasi Google, keamanan sesi, penghapusan fallback produksi, dan konsolidasi backend; setelah itu baru reliability offline, parity mobile, dan observability.

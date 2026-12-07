# Laporan Audit & Pelacakan Resolusi — FoCient (Focus & Efficient)

Direktori ini menyimpan arsip audit teknis dan keamanan sistem beserta status penanganannya.

## Daftar Laporan Audit
| Tanggal | Dokumen | Cakupan |
| :--- | :--- | :--- |
| **7 Des 2026** | [2026-12-07-comprehensive-12-domain-audit.md](2026-12-07-comprehensive-12-domain-audit.md) | Audit komprehensif 12 domain (Authentication, Authorization, Data Protection, Business Logic, Database Integrity, State Management, API Integration, Error Handling, Architecture, Testing, UI/UX, Dokumentasi) |
| **3 Des 2026** | [2026-12-03-system-audit.md](2026-12-03-system-audit.md) | Audit awal arsitektur, alur fitur, kerentanan keamanan, dan kesiapan produksi |

---

## Matriks Status Resolusi Temuan Audit (Per 7 Desember 2026)

| ID Audit | Prioritas | Ringkasan Temuan | Status Terkini | Referensi |
| :--- | :---: | :--- | :--- | :--- |
| **B-01** | Kritis | `POST /api/auth/google` menerima `googleUser` / JWT tanpa verifikasi kriptografis | **Selesai (Ditutup)** | Commit `48290b3` — verifikasi server-side Supabase Auth & Google `tokeninfo`, tolak payload mentah (`401`) |
| **B-02** | Kritis | `GET /api/auth/google` memiliki fallback auto-login `google.member@focient.dev` tanpa guard `NODE_ENV` | **Selesai (Ditutup)** | Commit `48290b3` — fallback demo dihapus + ditambah cookie CSRF `focient_oauth_state` |
| **B-03** | Tinggi | Cookie sesi `focient_token` disetel `httpOnly: false` & token/password tersimpan di `localStorage` | **Selesai (Ditutup)** | Commit `48290b3` — cookie `HttpOnly` + `Secure` (prod) + `SameSite=Lax`, penghapusan cache password/token klien |
| **B-05** | Tinggi | Fallback file `.focient_local_auth_db.json` aktif di production & ter-track di Git | **Selesai (Ditutup)** | Commit `48290b3` — dinonaktifkan di production saat `DATABASE_URL` ada + dihapus dari indeks Git (`git rm --cached`) |
| **B-04** | Tinggi | Dual-backend paralel antara Next.js API Routes dan Express Server | **Terbuka (Roadmap Fase 2)** | Tercatat pada rekomendasi strategis di [`system-specification.md`](../architecture/system-specification.md) |
| **B-06** | Tinggi | Fallback in-memory Redis/BullMQ saat Redis offline | **Terbuka (Roadmap Fase 2)** | Direkomendasikan *strict readiness check* & distributed rate limiter Redis/Upstash di production |
| **B-07** | Tinggi | Paritas status `NEEDS_ADJUSTMENT` pada model/mapper mobile Flutter | **Terbuka (Roadmap Mobile)** | Dijadwalkan pada sprint paritas klien Flutter |
| **B-08** | Sedang | Idempotency key & resolusi konflik sinkronisasi offline mobile | **Terbuka (Roadmap Mobile)** | Dijadwalkan bersamaan dengan pembaruan offline sync Flutter |
| **B-09** | Sedang | Fallback console OTP saat provider email belum terkonfigurasi | **Sebagian Ditutup** | `devCode` diblokir total di luar `NODE_ENV=development` (`48290b3`); perlu konfigurasi provider email produksi |
| **B-10** | Sedang | Application ID Android (`com.example.focient_mobile`) & release signing key | **Terbuka (Pra-Rilis Store)** | Diperlukan sebelum publikasi Google Play / App Store |
| **B-11** | Sedang | Prisma migration otomatis sebagai langkah release pada Docker Compose | **Terbuka (Operasional)** | Dijadwalkan pada pembaruan runbook/init container Docker |
| **B-12** | Sedang | `npm audit` di CI masih non-blocking (`|| true`) | **Terbuka (CI/CD)** | Disarankan menjadi gate blocking untuk severity `critical`/`high` |
| **B-13** | Rendah–Sedang | `postinstall` root menjalankan `prisma generate ... \|\| true` | **Terbuka (Maintenance)** | Disarankan memisahkan skrip dev vs CI strict |
| **B-14** | Rendah | Peringatan depresiasi React 18 pada Next.js 16 menuju Next.js 17 | **Terbuka (Roadmap Upgrade)** | Jadwalkan migrasi ke React 19 pada sprint pemeliharaan mendatang |

> **Catatan Tambahan Hardening 4 Des 2026 (`48290b3`):** Selain menutup B-01, B-02, B-03, dan B-05, sprint keamanan 4 Des 2026 juga menutup celah kritis tambahan di luar daftar audit 3 Des: reset kata sandi wajib OTP (`PASSWORD_RESET`), penghapusan kode bypass OTP hardcoded (`123456`/`512890`/`123123`), penghapusan `VAPID_PRIVATE_KEY` hardcoded, penguncian Web Push anti-IDOR/SSRF, upgrade OWASP PBKDF2-SHA512 210k iterasi per-user salt, HTTP security headers (`next.config.mjs`), autentikasi SSE `/api/realtime`, dan dual-gate `/api/dev/*`.

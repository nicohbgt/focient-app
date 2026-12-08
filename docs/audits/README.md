# Laporan Audit & Pelacakan Resolusi — FoCient (Focus & Efficient)

Direktori ini menyimpan arsip audit teknis dan keamanan sistem beserta status penanganannya.

## Daftar Laporan Audit
| Tanggal | Dokumen | Cakupan |
| :--- | :--- | :--- |
| **8 Des 2026 (Hotfix Produksi)** | [2026-12-08-production-hotfix-audit.md](2026-12-08-production-hotfix-audit.md) | Audit pra-commit hotfix produksi (Supabase PostgreSQL PgBouncer & schema self-heal, Google/credentials auth, isolasi 100% Mode Demo): menemukan & menutup 4 celah tambahan (HF-01 s.d. HF-04), skor hotfix **4.56 / 5** |
| **8 Des 2026 (7 Kriteria)** | [2026-12-08-code-quality-7-criteria-audit.md](2026-12-08-code-quality-7-criteria-audit.md) | Audit & refaktor kualitas kode 7 kriteria (Readability, Maintainability, Reliability, Security, Testability, Efficiency, Modularity): skor naik **3.13 → 4.41 / 5**, `: any` **103 → 24**, empty `catch {}` **40 → 0**, 0 `prisma.*` di controller Express, paket bersama `@focient/engine`, dan real runtime HTTP/DI tests |
| **7 Des 2026 (Pasca-Remediasi)** | [2026-12-07-post-remediation-12-domain-reaudit.md](2026-12-07-post-remediation-12-domain-reaudit.md) | Re-audit 12 domain pasca-eksekusi seluruh perbaikan P0/P1/P2 (skor naik **3.58 → 4.35 / 5**, 377 tes lulus, 0 vulnerabilities critical/high) |
| **7 Des 2026 (Pra-Remediasi)** | [2026-12-07-comprehensive-12-domain-audit.md](2026-12-07-comprehensive-12-domain-audit.md) | Audit komprehensif awal 12 domain (Authentication, Authorization, Data Protection, Business Logic, Database Integrity, State Management, API Integration, Error Handling, Architecture, Testing, UI/UX, Dokumentasi) |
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
| **B-07** | Tinggi | Paritas status `NEEDS_ADJUSTMENT` pada model/mapper mobile Flutter | **Selesai (Ditutup)** | Remediasi 7 Des 2026 — `TaskStatusEnum.needsAdjustment`, parser aman `recurrenceDays`, dan perbaikan stale cache kosong di `FocientRepository` |
| **B-08** | Sedang | Idempotency key & resolusi konflik sinkronisasi offline mobile | **Terbuka (Roadmap Mobile)** | Dijadwalkan bersamaan dengan pembaruan offline sync Flutter |
| **B-09** | Sedang | Fallback console OTP saat provider email belum terkonfigurasi | **Selesai (Ditutup)** | Remediasi 7 Des 2026 — OTP diredaksi total & *fail-closed* di `NODE_ENV=production` pada `apps/web/src/lib/email-service.ts` |
| **B-10** | Sedang | Application ID Android (`com.example.focient_mobile`) & release signing key | **Terbuka (Pra-Rilis Store)** | Diperlukan sebelum publikasi Google Play / App Store |
| **B-11** | Sedang | Prisma migration otomatis sebagai langkah release pada Docker Compose | **Terbuka (Operasional)** | Dijadwalkan pada pembaruan runbook/init container Docker |
| **B-12** | Sedang | `npm audit` di CI masih non-blocking (`|| true`) | **Selesai (Ditutup)** | Remediasi 7 Des 2026 — `npm run security:scan` (`--audit-level=critical`) kini blocking + branch `staging` ditambahkan di `.github/workflows/ci.yml` |
| **B-13** | Rendah–Sedang | `postinstall` root menjalankan `prisma generate ... \|\| true` | **Terbuka (Maintenance)** | Disarankan memisahkan skrip dev vs CI strict |
| **B-14** | Rendah | Peringatan depresiasi React 18 pada Next.js 16 menuju Next.js 17 | **Terbuka (Roadmap Upgrade)** | Jadwalkan migrasi ke React 19 pada sprint pemeliharaan mendatang |

> **Catatan Tambahan Hardening 4 Des 2026 (`48290b3`):** Selain menutup B-01, B-02, B-03, dan B-05, sprint keamanan 4 Des 2026 juga menutup celah kritis tambahan di luar daftar audit 3 Des: reset kata sandi wajib OTP (`PASSWORD_RESET`), penghapusan kode bypass OTP hardcoded (`123456`/`512890`/`123123`), penghapusan `VAPID_PRIVATE_KEY` hardcoded, penguncian Web Push anti-IDOR/SSRF, upgrade OWASP PBKDF2-SHA512 210k iterasi per-user salt, HTTP security headers (`next.config.mjs`), autentikasi SSE `/api/realtime`, dan dual-gate `/api/dev/*`.
>
> **Catatan Remediasi Audit 12 Domain (7 Des 2026):** Seluruh temuan P0, P1, dan P2 dari [`2026-12-07-comprehensive-12-domain-audit.md`](2026-12-07-comprehensive-12-domain-audit.md) telah dieksekusi: penghapusan bypass Google OAuth & kompatibilitas hash silang Web PBKDF2 ↔ Server bcrypt di `apps/server`, perbaikan alur 2-langkah `verifyResetOtp`, anti-user-enumeration `forgotPassword`, validasi Zod `UpdateProfileSchema`, rate limiter menyeluruh, migrasi Prisma `weekStartDay` & `quietHourEnabled`, penguatan Web `POST/PUT /api/tasks` (kepemilikan `categoryId`, jam 24h, kuota Top-3, no silent prod error), error boundaries `error.tsx` & `global-error.tsx`, `api-client.ts` berbasis `credentials: 'include'`, redaksi OTP produksi `email-service.ts`, sinkronisasi `<html lang>` & sweep cache logout, paritas DTO & perbaikan stale cache Flutter, serta CI gate blocking critical. Rincian lengkap tersedia di [`../changelogs/2026-12-07-audit-remediation.md`](../changelogs/2026-12-07-audit-remediation.md).

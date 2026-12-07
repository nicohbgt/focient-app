# Architecture Decision Records (ADR) — FoCient (Focus & Efficient)

Direktori ini mencatat keputusan arsitektur penting beserta konteks, alternatif yang dipertimbangkan, dan konsekuensinya pada sistem **FoCient (Focus & Efficient)**.

| ID | Judul | Fokus Keputusan |
| :--- | :--- | :--- |
| [ADR-001](ADR-001-monorepo-tech-stack.md) | Monorepo Architecture & Unified Tech Stack | Pemisahan `apps/*` (`web`, `server`, `mobile`) dan `packages/*` (`contracts`, `database`, `ui-tokens`) berbasis Turborepo |
| [ADR-002](ADR-002-guilt-free-adaptive-engine.md) | Guilt-Free Adaptive Engine & Reschedule Heuristics | Empat algoritma inti penjadwalan adaptif dan larangan kosakata menghakimi |
| [ADR-003](ADR-003-auth-session-security.md) | Auth, Verified Google OIDC, Hashed OTP & Session Revocation | Standar keamanan sesi, verifikasi OAuth server-side, OTP ter-hash, dan pencabutan sesi |
| [ADR-004](ADR-004-offline-drift-persistence-deferral.md) | Offline Drift/SQLite Persistence Phasing | Strategi penahapan persistensi offline mobile agar build lintas platform tetap stabil |
| [ADR-005](ADR-005-calendar-integration-scope.md) | Calendar Integration Strategy & Two-Way Sync Phasing | Ekspor universal RFC 5545 `.ics` pada fase awal sebelum sinkronisasi dua arah Google/Outlook |
| [ADR-006](ADR-006-timezone-and-dst-handling.md) | IANA Timezone & Daylight Saving Time (DST) Resilience | Normalisasi batas hari lokal berbasis zona waktu IANA termasuk transisi DST 23 jam / 25 jam |

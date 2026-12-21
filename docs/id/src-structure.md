# Proposal: Aturan Penempatan File & Mapping Modul (src/)

Status: **PROPOSAL — belum diimplementasi**
Diperbarui: 2026-12-22
Cakupan: reorganisasi `src/` dari layout datar menjadi layout bersarang
(`functions/{core,commands,flags}`, `constants/{core,commands,flags}`,
`types/{core,commands,flags}`).

> Catatan: `src/cli/` **tidak masuk** dalam skema ini — `src/cli/` tetap
> sebagai satu-satunya tempat handler subcommand & dispatch entry point
> (lihat §1). Struktur yang di-*move* hanya isi `src/functions`,
> `src/constants`, dan `src/types`.

---

## 1. Tujuan & Prinsip

1. **Satu fungsi per kategori** — setiap folder hanya memuat satu jenis
   deklarasi:
   - `functions/` → khusus `function` & arrow function (eksekusi/logika)
   - `constants/` → khusus konstanta & variable
   - `types/` → khusus `type` & `interface` (type-only, tanpa runtime code)
2. **Segmentasi `core` / `commands` / `flags`** di tiap kategori:
   - `core/` — dipakai lintas perintah (dipakai oleh ≥2 subcommand, atau
     merupakan utilitas fundamental)
   - `commands/` — spesifik satu subcommand (1:1 dengan nama command di
     `src/cli/commands/`)
   - `flags/` — parser & konfigurasi flag (dipakai oleh command handler,
     bukan logika domain)
3. **Dependensi satu arah** — `core` tidak boleh import dari
   `commands`/`flags`; `commands` boleh import `core` & `flags`;
   `flags` boleh import `core`; `cli` boleh import semuanya.
4. **Tanpa transpilation** — semua import tetap eksplisit `.js`
   (NodeNext), sesuai `tsconfig.json`.
5. **Type-only di `types/`** — dilarang ada `const`/`class`/runtime value
   di `types/` (selain `as const` object yang memang dibutuhkan sebagai
   tipe, mis. `ExitCode` di `constants/exit-codes.ts`).

## 2. Struktur Target

```
src/
├── cli/
│   ├── index.ts                        # entry point + dispatch
│   └── commands/                       # 1 file per subcommand
│       ├── audit-functions.ts
│       ├── doctor.ts
│       ├── log.ts
│       └── scan-file.ts
├── functions/
│   ├── core/                           # utilitas bersama
│   │   ├── ensure-zhi-dir.ts           # findProjectRoot, ensureZhiDir
│   │   ├── output-dir.ts             # saveJsonFile, ensureOutputDir
│   │   ├── scan.ts                   # scanFiles, extractSymbols
│   │   └── log.ts                    # appendLog, readLog, clearLog, readLast, readSince
│   ├── commands/                       # handler helper per subcommand
│   │   ├── audit-rules.ts            # auditFile (logika domain audit:functions)
│   │   ├── audit-targets.ts          # penentuan target audit (per command)
│   │   └── doctor-checks.ts          # runDoctorChecks (logika domain doctor)
│   └── flags/                          # parser & konfigurasi flag
│       └── parse-flags.ts            # parseFlags (global flags)
├── constants/
│   ├── core/
│   │   ├── exit-codes.ts             # ExitCode (OK/FAIL/USAGE/ENV_GUARD)
│   │   ├── gitignore-entries.ts      # GITIGNORE_MANDATORY/RECOMMENDED
│   │   └── log-limits.ts             # LOG_MAX_ENTRIES, LOG_DEFAULT_LIMIT
│   ├── commands/
│   │   └── scan.ts                  # DEFAULT_SCAN_EXTS, DEFAULT_SCAN_FOLDER,
│   │                                  # SCAN_ALWAYS_IGNORED, SCAN_IGNORED_DIR_NAMES
│   └── flags/
│       └── (kosong untuk saat ini)  # konfigurasi flag bila ada di masa depan
└── types/
    ├── core/
    │   ├── cli.ts                    # CliFlags
    │   ├── gitignore.ts              # GitignoreSpec
    │   └── log.ts                    # LogEntry, LogSubFlags
    ├── commands/
    │   ├── audit.ts                  # AuditStatus, AuditDetail, AuditFunctionFinding,
    │   │                                AuditFileReport, AuditFunctionsFlags
    │   ├── doctor.ts                 # DoctorStatus, DoctorCheck, DoctorFlags
    │   └── scan.ts                   # ScanOptions, ScanResult, ScannedSymbol*,
    │                                   ScannedFileSymbols, ScanFileJsonOutput
    └── flags/
        └── (kosong untuk saat ini)  # tipe konfigurasi flag bila ada
```

> **Catatan:** `constants/flags/` dan `types/flags/` saat ini kosong —
> dibiarkan sebagai placeholder agar skema tetap 3-segmen konsisten.
> Isi saat ada flag baru yang butuh konfigurasi (mis. validasi `--limit`).

## 3. Mapping File Lama → File Baru

### `src/functions/` (semua ke subfolder)

| File saat ini | Tujuan | Alasan |
|---|---|---|
| `functions/ensure-zhi-dir.ts` | `functions/core/` | dipakai oleh `doctor`, `audit`, `scan:file` → utilitas bersama |
| `functions/output-dir.ts` | `functions/core/` | dipakai oleh semua handler yang perlu `saveJsonFile` → utilitas bersama |
| `functions/scan.ts` | `functions/core/` | dipakai oleh `audit:functions` & `scan:file` → logika bersama |
| `functions/log.ts` | `functions/core/` | dipakai oleh `zhi log` (tambah dipanggil dari `cli/index.ts`) → logika bersama |
| `functions/audit-rules.ts` | `functions/commands/` | logika domain **hanya** untuk `audit:functions` |
| `functions/audit-targets.ts` | `functions/commands/` | penentuan target audit, spesifik command |
| `functions/doctor-checks.ts` | `functions/commands/` | logika domain **hanya** untuk `doctor` |
| `functions/parse-flags.ts` | `functions/flags/` | parser global flag (bukan logika command) |

### `src/constants/` (semua ke subfolder)

| File saat ini | Tujuan | Alasan |
|---|---|---|
| `constants/exit-codes.ts` | `constants/core/` | dipakai oleh semua handler (dispatch, error mapping) → konstanta bersama |
| `constants/gitignore-entries.ts` | `constants/core/` | dipakai oleh audit/scan untuk filtering → konstanta bersama |
| `constants/log-limits.ts` | `constants/core/` | batas log yang dipakai `functions/core/log.ts` → konstanta bersama |
| `constants/scan.ts` | `constants/commands/` | konstanta default spesifik `scan:file` & `audit:functions` |

### `src/types/` (semua ke subfolder)

| File saat ini | Tujuan | Alasan |
|---|---|---|
| `types/cli.ts` | `types/core/` | `CliFlags` dipakai oleh `cli/index.ts` (dispatch) → tipe bersama |
| `types/gitignore.ts` | `types/core/` | `GitignoreSpec` dipakai oleh `constants/core/gitignore-entries.ts` |
| `types/log.ts` | `types/core/` | `LogEntry`/`LogSubFlags` dipakai oleh `functions/core/log.ts` & `cli/commands/log.ts` |
| `types/audit.ts` | `types/commands/` | spesifik `audit:functions` |
| `types/doctor.ts` | `types/commands/` | spesifik `doctor` |
| `types/scan.ts` | `types/commands/` | spesifik `scan:file` & `audit:functions` (shared antar keduanya) |

> `types/scan.ts` masuk `commands/` karena dipakai oleh 2 command yang
> sama konteksnya (scan + audit). Jika di masa depan ada command lain yang
> berbeda konteks memakai tipe scan, pertimbangkan naik ke `core/`.

## 4. Aturan Dependensi (import graph)

```
cli/  ──→  functions/{core,commands,flags}
cli/  ──→  constants/{core,commands,flags}
cli/  ──→  types/{core,commands,flags}

functions/commands/  ──→  functions/core/       ✓
functions/commands/  ──→  constants/commands/   ✓
functions/commands/  ──→  constants/core/       ✓
functions/commands/  ──→  types/commands/       ✓
functions/commands/  ──→  types/core/           ✓
functions/commands/  ──✗──→ functions/flags/   ✗  (flags bukan logika domain)

functions/flags/     ──→  types/flags/          ✓
functions/flags/     ──→  types/core/           ✓
functions/flags/     ──✗──→ functions/core/     ✗  (parser tidak butuh logika)
functions/flags/     ──✗──→ functions/commands/ ✗

functions/core/      ──→  constants/core/       ✓
functions/core/      ──→  types/core/           ✓
functions/core/      ──✗──→ constants/commands/ ✗  (core tidak tahu command)
functions/core/      ──✗──→ types/commands/     ✗  (core tidak tahu command)

constants/*          ──→  types/*               ✓  (type-only import)
constants/*          ──✗──→ functions/*         ✗  (konstanta tidak memanggil fungsi)

types/*              ──✗──→ (import apa pun runtime) ✗  (type-only module)
```

**Prinsip utama:** dependensi selalu mengalir **dari spesifik ke umum**
(`commands → core`, `cli → semua`). `core/` tidak boleh pernah import
modul `commands/` atau `flags/`.

## 5. Aturan Penamaan

1. **kebab-case** untuk nama file: `scan-file.ts`, `exit-codes.ts`,
   `parse-flags.ts` — bukan camelCase.
2. Nama file `functions/commands/` **mirip 1:1** dengan command:
   - `src/cli/commands/scan-file.ts` (handler) ↔
     `src/functions/commands/audit-rules.ts` (logika domain)
   - Jika satu command punya beberapa modul domain, gunakan prefiks
     command: `audit-rules.ts`, `audit-targets.ts`.
3. Nama export **PascalCase** untuk tipe, **camelCase** untuk
   fungsi/const.
4. Tipe di `types/` wajib `export interface` atau `export type` —
   tidak boleh ada `export const` (kecuali `as const` object seperti
   `ExitCode` di `constants/`).

## 6. Migrasi (langkah kerja)

1. Buat semua folder baru:
   `functions/{core,commands,flags}`, `constants/{core,commands,flags}`,
   `types/{core,commands,flags}`.
2. `git mv` setiap file sesuai mapping §3.
3. Perbaiki **semua** import path di seluruh `src/` — path relatif
   bertambah 1 level, mis.
   - `../../constants/exit-codes.js` → `../../../constants/core/exit-codes.js`
   - `../functions/scan.js` → `../core/scan.js` (dari `functions/commands/`)
4. Tambah **index barrel** (opsional, recommended) di tiap subfolder
   untuk menyederhanakan import:
   - `functions/core/index.ts` → re-export semua util
   - `constants/core/index.ts` → re-export semua konstanta
   - `types/core/index.ts` → re-export semua tipe
   - (barrel hanya untuk `core/`, bukan untuk `commands/` agar
     tidak menyembunyikan dependensi spesifik command)
5. `npm run typecheck` → pastikan zero error.
6. `npm run build` → pastikan `postbuild-check.mjs` lulus.
7. `git add` & commit dengan pesan:
   `refactor(src): reorganize into functions/constants/types × core/commands/flags layout`
8. Update `AGENTS.md` §Repo Layout dengan struktur baru.

## 7. Checklist Sebelum Merge

- [ ] `npm run typecheck` lulus tanpa error
- [ ] `npm run build` lulus (termasuk `postbuild-check.mjs`)
- [ ] Tidak ada file di `functions/core/` atau `functions/flags/` yang
      import dari `functions/commands/`
      (verifikasi: `grep -r "functions/commands" src/functions/core/ src/functions/flags/` → kosong)
- [ ] Tidak ada file `core/` yang import `commands/` atau `flags/`
      (verifikasi: `grep -r "commands\|flags" src/*/core/` → kosong)
- [ ] `types/` tetap type-only (grep `export const` di `types/` → tidak ada)
- [ ] `AGENTS.md` §Repo Layout ter-update
- [ ] `docs/id/` — semua referensi path ke `src/functions/*` di
      dokumentasi command (scan/file.md, audit/functions.md, doctor.md,
      log.md, flags/*.md) ter-update ke path baru

## 8. Yang TIDAK Berubah

- `src/cli/` tetap di tempat (entry point + handler command)
- `scripts/`, `templates/`, `.output/` tidak terpengaruh
- `tsconfig.json` tidak perlu perubahan (masih `rootDir: "src"`,
  `outDir: "dist"`)
- `package.json` `bin` tetap `./dist/cli/index.js`

## 9. Alternatif yang Ditolak

- **Menempatkan handler di `functions/commands/`** — ditolak:
  `src/cli/` adalah satu-satunya tempat yang tahu dispatch & exit code
  mapping; memindah handler ke `functions/` mencampurkan lapisan.
- **Menambahkan `services/`** — ditolak: scope terlalu luas, CLI kecil
  tidak butuh lapisan service terpisah.
- **Menggunakan barrel di `commands/`** — ditolak: menyembunyikan
  dependensi spesifik command; lebih baik import eksplisit.

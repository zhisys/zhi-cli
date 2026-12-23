# Proposal: Aturan Penempatan File & Mapping Modul (src/)

Status: **TERIMPLEMENTASI** (2026-12-22)
Diperbarui: 2026-12-22
Cakupan: reorganisasi `src/` dari layout datar menjadi layout bersarang
(`functions/{shared,commands,flags}`, `constants/{shared,commands,flags}`,
`types/{shared,commands,flags}`).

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
2. **Segmentasi `shared` / `commands` / `flags`** di tiap kategori:
   - `shared/` — utilitas fundamental & logika yang dipakai ≥2 subcommand
   - `commands/` — **hanya** file yang namanya persis sama (base name,
     tanpa `.ts`) dengan file di `src/cli/commands/`. Syarat 1:1 mapping.
     Tiap file berisi modul kosong (JSDoc header + komentar "reserved
     placeholder") sampai logika di `shared/` memang dipindah.
   - `flags/` — **hanya** file yang punya proposal di `docs/id/proposals/flags/<nama>.md`
     (base name tanpa `.ts` sama dengan nama proposal).
     Tiap file berisi modul kosong (JSDoc header + rujukan proposal).
     `parse-flags.ts` tetap di `shared/` karena tidak ada proposal
     `docs/id/proposals/flags/parse-flags.md`.
3. **Dependensi satu arah** — `shared` tidak boleh import dari
   `commands`/`flags`; `commands` boleh import `shared` & `flags`;
   `flags` boleh import `shared`; `cli` boleh import semuanya.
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
│       ├── ts-functions.ts
│       ├── doctor.ts
│       ├── log.ts
│       └── ts-scan.ts
├── functions/
│   ├── shared/                           # utilitas bersama (dipakai ≥2 subcommand,
│   │   │                                  # ATAU domain 1 command yang bukan file 1:1)
│   │   ├── audit-rules.ts              # auditFile (logika domain ts-functions,
│   │   │                                  # Fix #13 — dipindah dari commands/ karena
│   │   │                                  # base name bukan 1:1 dengan cli/commands/)
│   │   ├── audit-targets.ts            # resolveAuditTargets (penentuan target audit,
│   │   │                                  # Fix #13 — dipindah dari commands/)
│   │   ├── ensure-zhi-dir.ts           # findProjectRoot, ensureZhiDir
│   │   └── parse-flags.ts            # parseFlags (global flags — tidak ada proposal
│   │                                  # docs/id/proposals/flags/parse-flags.md, jadi tetap shared/)
│   ├── commands/                       # logika domain spesifik 1 command
│   │   ├── doctor.ts                   # runDoctorChecks (digabung dari doctor-checks.ts)
│   │   ├── log.ts                      # appendLog, readLog, clearLog, readLast, readSince
│   │   └── ts-scan.ts                      # scanFiles, extractSymbols
│   └── flags/                          # implementasi flag spesifik (ada proposal di docs/id/proposals/flags/)
│       ├── folder.ts                   # kosong — JSDoc header only
│       ├── limit.ts                    # kosong — JSDoc header only
│       ├── save.ts                     # saveJsonFile, ensureOutputDir (helper --save flag)
│       └── print.ts                    # kosong — JSDoc header only
├── constants/
│   ├── shared/
│   │   ├── exit-codes.ts             # ExitCode (OK/FAIL/USAGE/ENV_GUARD)
│   │   └── gitignore-entries.ts      # GITIGNORE_MANDATORY/RECOMMENDED
│   ├── commands/                       # konstanta spesifik 1 command
│   │   ├── ts-scan.ts                      # DEFAULT_SCAN_EXTS, DEFAULT_SCAN_FOLDER,
│   │   │                               # SCAN_ALWAYS_IGNORED, SCAN_IGNORED_DIR_NAMES
│   │   ├── doctor.ts                   # kosong — JSDoc header only
│   │   └── log.ts                      # LOG_MAX_ENTRIES, LOG_DEFAULT_LIMIT
│   └── flags/                          # reserved placeholder (rule: ada proposal di docs/id/proposals/flags/)
│       ├── folder.ts                   # kosong — JSDoc header only
│       ├── limit.ts                    # kosong — JSDoc header only
│       ├── save.ts                     # kosong — JSDoc header only
│       └── print.ts                    # kosong — JSDoc header only
└── types/
    ├── shared/
    │   ├── cli.ts                    # CliFlags
    │   └── gitignore.ts              # GitignoreSpec
    ├── commands/                       # tipe spesifik 1 command
    │   ├── ts-functions.ts          # AuditStatus, AuditDetail, AuditFunctionFinding,
    │   │                                  AuditFileReport, AuditFunctionsFlags
    │   ├── ts-scan.ts                      # ScanOptions, ScanResult, ScannedSymbol*,
    │   │                                  ScannedFileSymbols, ScanFileJsonOutput
    │   ├── doctor.ts                   # DoctorStatus, DoctorCheck, DoctorFlags
    │   └── log.ts                      # LogEntry, LogSubFlags
    └── flags/                          # reserved placeholder (rule: ada proposal di docs/id/proposals/flags/)
        ├── folder.ts                   # kosong — JSDoc header only
        ├── limit.ts                    # kosong — JSDoc header only
        ├── save.ts                     # kosong — JSDoc header only
        └── print.ts                    # kosong — JSDoc header only
```

> **Catatan:** folder `commands/` kini berisi logika domain & tipe yang
> memang spesifik untuk 1 command (ts-functions, doctor, ts-scan),
> bukan lagi placeholder kosong. File placeholder yang tersisa (JSDoc
> header only) adalah untuk command/flag yang belum punya modul terpisah.
> Folder `flags/` masih berisi placeholder karena belum ada flag yang
> butuh modul implementasi terpisah.

## 3. Mapping File Lama → File Baru

### `src/functions/` (semua ke subfolder)

| File lama | Tujuan final | Alasan |
|---|---|---|
| `functions/ensure-zhi-dir.ts` | `functions/shared/` | dipakai oleh `doctor`, `ts-functions`, `ts-scan` → utilitas bersama |
| `functions/output-dir.ts` | `functions/shared/` | dipakai oleh semua handler yang perlu `saveJsonFile` → utilitas bersama |
| `functions/scan.ts` | `functions/shared/` | dipakai oleh `ts-functions` & `ts-scan` → logika bersama |
| `functions/log.ts` | `functions/shared/` | dipakai oleh `zhi-cli log` + dipanggil dari `cli/index.ts` → logika bersama |
| `functions/parse-flags.ts` | `functions/shared/` | parser global flag — dipakai semua subcommand |
| `functions/audit-rules.ts` | `functions/shared/audit-rules.ts` (Fix #13) | base name bukan 1:1 dengan `cli/commands/` → `shared/` |
| `functions/audit-targets.ts` | `functions/shared/audit-targets.ts` (Fix #13) | base name bukan 1:1 dengan `cli/commands/` → `shared/` |
| `functions/doctor-checks.ts` | digabung ke `functions/commands/doctor.ts` | logika domain **hanya** `doctor`; digabung ke placeholder `doctor.ts` agar tidak ada file terpisah yang hanya dipanggil 1x |

> **Rule 1:1 di `flags/`** — file masuk `{functions|constants|types}/flags/`
> **hanya** jika ada proposal `docs/id/proposals/flags/<base-name>.md`. Proposal
> flag yang ada saat ini: `folder.md`, `limit.md`, `print.md`, `save.md`.
> Karena tidak ada `parse-flags.md`, `parse-flags.ts` masuk `shared/`.
> Contoh valid di masa depan: bila proposal `--folder` diimplementasi
> sebagai modul terpisah, `flags/folder.ts` valid.
>
> **Rule 1:1 di `commands/`** — file masuk `{functions|constants|types}/commands/`
> **hanya** jika base name-nya persis sama dengan file di `cli/commands/`,
> ATAU nama file-nya sudah jelas spesifik ke 1 command (logika domain
> yang tidak dipakai command lain). Nama command saat ini:
> `ts-functions`, `doctor`, `log`, `ts-scan` (renamed Fix #17/#18;
> nama lama `audit-functions`/`scan-file` tak dipakai lagi).
> Module `audit-rules.ts` & `audit-targets.ts` kini masuk `functions/shared/`
> (Fix #13, 2026-12-22): base name-nya tidak 1:1 dengan
> `cli/commands/ts-functions.ts` — sesuai rule §5.2, modul yang
> bukan command masuk `shared/`. Sebelumnya di `functions/commands/`
> dengan allow-list; allow-list kini kosong.
> `doctor-checks.ts` digabung ke `functions/commands/doctor.ts` karena hanya
> dipanggil oleh `cli/commands/doctor.ts`. `functions/commands/ts-scan.ts`
> dan `functions/commands/log.ts` kini berisi logika nyata (dipindah dari
> `shared/`) karena masing-masing hanya dipanggil oleh command-nya sendiri.

### `src/constants/` (semua ke subfolder)

| File lama | Tujuan final | Alasan |
|---|---|---|
| `constants/exit-codes.ts` | `constants/shared/` | dipakai oleh semua handler (dispatch, error mapping) → konstanta bersama |
| `constants/gitignore-entries.ts` | `constants/shared/` | dipakai oleh `constants/commands/ts-scan.ts` untuk filtering → konstanta bersama |
| `constants/log-limits.ts` | `constants/commands/log.ts` | konstanta batas log yang hanya dipakai `zhi-cli log` → konstanta spesifik log command |
| `constants/scan.ts` | `constants/commands/ts-scan.ts` | konstanta default yang hanya dipakai oleh `ts-scan` & `ts-functions` handler (keduanya terkait scan) |

### `src/types/` (semua ke subfolder)

| File lama | Tujuan final | Alasan |
|---|---|---|
| `types/cli.ts` | `types/shared/` | `CliFlags` dipakai oleh `cli/index.ts` (dispatch) → tipe bersama |
| `types/gitignore.ts` | `types/shared/` | `GitignoreSpec` dipakai oleh `constants/shared/gitignore-entries.ts` → tipe bersama |
| `types/log.ts` | `types/commands/log.ts` | `LogEntry`/`LogSubFlags` hanya dipakai `zhi-cli log` (functions/commands/log.ts + cli/commands/log.ts) → tipe spesifik log command |
| `types/audit.ts` | `types/commands/ts-functions.ts` | tipe spesifik `ts-functions` — tidak dipakai command lain |
| `types/doctor.ts` | `types/commands/doctor.ts` | tipe spesifik `doctor` — tidak dipakai command lain |
| `types/scan.ts` | `types/commands/ts-scan.ts` | tipe spesifik `ts-scan` (shared dengan `ts-functions` lewat `constants/commands/ts-scan.ts`) |

> **Rule 1:1 di `types/`** — sama: file masuk `types/commands/` hanya jika
> namanya persis sama dengan nama file di `cli/commands/`
> (mis. `ts-scan.ts`, `ts-functions.ts`). `types/shared/` hanya
> untuk tipe yang benar-benar dipakai lintas-command.

## 4. Aturan Dependensi (import graph)

```
cli/  ──→  functions/{shared,commands,flags}
cli/  ──→  constants/{shared,commands,flags}
cli/  ──→  types/{shared,commands,flags}

functions/commands/  ──→  functions/shared/       ✓
functions/commands/  ──→  constants/shared/       ✓
functions/commands/  ──→  types/shared/           ✓
functions/commands/  ──→  types/commands/         ✓  (tipe spesifik command)
functions/commands/  ──→  constants/commands/     ✓  (konstanta spesifik command)
functions/commands/  ──✗──→ functions/flags/     ✗  (flags bukan logika domain)

constants/commands/  ──→  types/commands/         ✓  (type-only import)
constants/commands/  ──→  constants/shared/       ✓  (mis. ts-scan.ts → gitignore-entries.ts)
constants/commands/  ──✗──→ functions/*            ✗  (konstanta tidak memanggil fungsi)

functions/flags/     ──→  types/flags/            ✓
functions/flags/     ──→  types/shared/           ✓
functions/flags/     ──✗──→ functions/shared/     ✗  (parser tidak butuh logika)
functions/flags/     ──✗──→ functions/commands/  ✗

functions/shared/    ──→  constants/shared/       ✓
functions/shared/    ──→  types/shared/           ✓
functions/shared/    ──✗──→ functions/commands/   ✗  (shared tidak tahu command)
functions/shared/    ──✗──→ functions/flags/      ✗  (shared tidak depend pada parser)

constants/*          ──→  types/*               ✓  (type-only import)
constants/*          ──✗──→ functions/*        ✗  (konstanta tidak memanggil fungsi)

types/*              ──✗──→ (import apa pun runtime) ✗  (type-only module)
```

**Prinsip utama:**
- Dependensi selalu mengalir **dari spesifik ke umum** (`commands → shared`,
  `cli → semua`). `shared/` boleh import `commands/` (konstanta/tipe
  command) untuk keperluan lookup, tapi tidak boleh import
  `functions/commands/` (logika domain).
- `functions/commands/` boleh import `types/commands/` &
  `constants/commands/` karena keduanya adalah data/tipe pendukung,
  bukan logika domain.

## 5. Aturan Penamaan

1. **kebab-case** untuk nama file: `ts-scan.ts`, `exit-codes.ts`,
   `parse-flags.ts` — bukan camelCase.
2. **Rule 1:1 untuk `commands/`** — file masuk
   `{functions|constants|types}/commands/` **hanya** jika base name-nya
   (tanpa `.ts`) **persis sama** dengan nama file di `cli/commands/`.
   - Nama command saat ini: `ts-functions`, `doctor`, `log`, `ts-scan`
     (renamed Fix #17/#18; nama lama `audit-functions`/`scan-file` tak
     dipakai lagi)
   - Jadi `functions/commands/ts-scan.ts` valid, tapi
     `functions/commands/scan.ts` **tidak valid** (bukan 1:1) → masuk `shared/`
   - Jika satu command di masa depan butuh modul domain terpisah, beri
     nama yang persis sama dengan file command-nya (mis.
     `cli/commands/ts-scan.ts` + `functions/commands/ts-scan.ts`)
3. **Rule 1:1 untuk `flags/`** — file masuk
   `{functions|constants|types}/flags/` **hanya** jika ada proposal
   `docs/id/proposals/flags/<base-name>.md`.
   - Proposal yang ada saat ini: `folder.md`, `limit.md`, `print.md`, `save.md`
   - Jadi `flags/folder.ts` valid **jika** modulnya dibuat;
     `flags/parse-flags.ts` **tidak valid** (tidak ada proposal
     `parse-flags.md`) → masuk `shared/`
   - Bila di masa depan ada proposal flag baru (mis. `docs/id/proposals/flags/paths.md`),
     barulah file `flags/paths.ts` boleh dibuat
4. Nama export **PascalCase** untuk tipe, **camelCase** untuk
   fungsi/const.
5. Tipe di `types/` wajib `export interface` atau `export type` —
   tidak boleh ada `export const` (kecuali `as const` object seperti
   `ExitCode` di `constants/`).

## 6. Migrasi (langkah kerja)

> **Status: sudah dieksekusi** (commit `541efef`, `106ec5f`, `df602ec`+)
> — bagian ini adalah catatan proses; langkah 1–8 sudah selesai.

1. ~~Buat semua folder baru~~ ✅
   `functions/{shared,commands,flags}`, `constants/{shared,commands,flags}`,
   `types/{shared,commands,flags}`.
2. ~~`git mv` setiap file sesuai mapping §3~~ ✅
   - `core/` direname ke `shared/` (`git mv`)
   - File di `commands/` & `flags/` dibuat sebagai placeholder kosong
     (JSDoc header only), sesuai rule 1:1
3. ~~Perbaiki **semua** import path di seluruh `src/`~~ ✅
4. **Index barrel** (opsional, belum dibuat)
   Bila import antar modul terasa panjang, tambahkan:
   - `functions/shared/index.ts` → re-export semua util
   - `constants/shared/index.ts` → re-export semua konstanta
   - `types/shared/index.ts` → re-export semua tipe
   - (barrel hanya untuk `shared/`, bukan untuk `commands/`/`flags/`
     agar tidak menyembunyikan dependensi spesifik command)
5. ~~`npm run typecheck` → zero error~~ ✅
6. ~~`npm run build` → `postbuild-check.mjs` lulus~~ ✅
7. ~~Commit~~ ��
   - `541efef` — reorganisasi awal (layout flat → `core/` subfolder)
   - `106ec5f` — rename `core/` → `shared/` + placeholder `commands/`/`flags/`
   - (commit tahap 2) — pindah modul spesifik 1 command dari `shared/` ke
     `commands/`: `doctor` (gabungan doctor-checks) → `functions/commands/`,
     `audit-rules`/`audit-targets` → `functions/shared/` (Fix #13, bukan 1:1 nama),
     `scan` → `constants/commands/ts-scan.ts`,
     `audit`/`doctor`/`scan` types → `types/commands/`
8. ~~Update `AGENTS.md` §Repo Layout~~ ✅

## 7. Checklist Sebelum Merge

- [x] `npm run typecheck` lulus tanpa error
- [x] `npm run build` lulus (termasuk `postbuild-check.mjs`)
- [x] Tidak ada file di `functions/shared/` atau `functions/flags/` yang
      import dari `functions/commands/`
      (verifikasi: `grep -r "functions/commands" src/functions/shared/ src/functions/flags/` → kosong)
- [x] Tidak ada file `shared/` yang import `commands/` atau `flags/`
      (verifikasi: `grep -r "commands\|flags" src/*/shared/` → kosong)
- [x] Verifikasi rule 1:1 — setiap file di `{functions|constants|types}/commands/`
      punya base name yang sama dengan file di `cli/commands/`
      (verifikasi: untuk tiap `X.ts` di `*/commands/`, cek `cli/commands/X.ts`
      ada; saat ini `ts-functions.ts`, `doctor.ts`, `log.ts`, `ts-scan.ts`
      → semua ada di `cli/commands/` → lulus)
- [x] Verifikasi rule 1:1 di `flags/` — setiap file di
      `{functions|constants|types}/flags/` punya proposal
      `docs/id/proposals/flags/<base-name>.md` yang sesuai
      (verifikasi: `folder.ts`, `limit.ts`, `save.ts`, `print.ts`
      → semua proposal ada di `docs/id/proposals/flags/` → lulus)
- [x] `types/` tetap type-only (grep `export const` di `types/` → tidak ada;
      file placeholder di `types/commands/` & `types/flags/` hanya berisi
      JSDoc, tanpa `export const`)
- [x] `AGENTS.md` §Repo Layout ter-update
- [x] `docs/id/` — semua referensi path ke `src/functions/*` di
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
- **Menghapus folder `commands/`/`flags/` karena masih kosong** — ditolak:
  file placeholder sengaja dipertahankan agar rule 1:1 bisa diverifikasi
  secara statis (grep base name), dan agar lokasi file baru sudah
  terdefinisi sejak awal tanpa perlu membuat folder lagi di masa depan.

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
   - `flags/` — **hanya** file yang punya proposal di `docs/id/flags/<nama>.md`
     (base name tanpa `.ts` sama dengan nama proposal).
     Tiap file berisi modul kosong (JSDoc header + rujukan proposal).
     `parse-flags.ts` tetap di `shared/` karena tidak ada proposal
     `docs/id/flags/parse-flags.md`.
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
│       ├── audit-functions.ts
│       ├── doctor.ts
│       ├── log.ts
│       └── scan-file.ts
├── functions/
│   ├── shared/                           # utilitas bersama & logika domain
│   │   ├── ensure-zhi-dir.ts           # findProjectRoot, ensureZhiDir
│   │   ├── output-dir.ts             # saveJsonFile, ensureOutputDir
│   │   ├── scan.ts                   # scanFiles, extractSymbols
│   │   ├── log.ts                    # appendLog, readLog, clearLog, readLast, readSince
│   │   ├── audit-rules.ts            # auditFile (logika domain audit:functions)
│   │   ├── audit-targets.ts          # resolveAuditTargets (penentuan target audit)
│   │   ├── doctor-checks.ts          # runDoctorChecks (logika domain doctor)
│   │   └── parse-flags.ts            # parseFlags (global flags — tidak ada proposal
│   │                                  # docs/id/flags/parse-flags.md, jadi tetap shared/)
│   ├── commands/                       # reserved placeholder (1:1 rule)
│   │   ├── audit-functions.ts          # kosong — JSDoc header only
│   │   ├── doctor.ts                   # kosong — JSDoc header only
│   │   ├── log.ts                      # kosong — JSDoc header only
│   │   └── scan-file.ts                # kosong — JSDoc header only
│   └── flags/                          # reserved placeholder (rule: ada proposal di docs/id/flags/)
│       ├── folder.ts                   # kosong — JSDoc header only
│       ├── limit.ts                    # kosong — JSDoc header only
│       ├── save.ts                     # kosong — JSDoc header only
│       └── print.ts                    # kosong — JSDoc header only
├── constants/
│   ├── shared/
│   │   ├── exit-codes.ts             # ExitCode (OK/FAIL/USAGE/ENV_GUARD)
│   │   ├── gitignore-entries.ts      # GITIGNORE_MANDATORY/RECOMMENDED
│   │   ├── log-limits.ts             # LOG_MAX_ENTRIES, LOG_DEFAULT_LIMIT
│   │   └── scan.ts                  # DEFAULT_SCAN_EXTS, DEFAULT_SCAN_FOLDER,
│   │                                  # SCAN_ALWAYS_IGNORED, SCAN_IGNORED_DIR_NAMES
│   ├── commands/                       # reserved placeholder (1:1 rule)
│   │   ├── audit-functions.ts          # kosong — JSDoc header only
│   │   ├── doctor.ts                   # kosong — JSDoc header only
│   │   ├── log.ts                      # kosong — JSDoc header only
│   │   └── scan-file.ts                # kosong — JSDoc header only
│   └── flags/                          # reserved placeholder (rule: ada proposal di docs/id/flags/)
│       ├── folder.ts                   # kosong — JSDoc header only
│       ├── limit.ts                    # kosong — JSDoc header only
│       ├── save.ts                     # kosong — JSDoc header only
│       └── print.ts                    # kosong — JSDoc header only
└── types/
    ├── shared/
    │   ├── cli.ts                    # CliFlags
    │   ├── gitignore.ts              # GitignoreSpec
    │   ├── log.ts                    # LogEntry, LogSubFlags
    │   ├── audit.ts                  # AuditStatus, AuditDetail, AuditFunctionFinding,
    │   │                                AuditFileReport, AuditFunctionsFlags
    │   ├── doctor.ts                 # DoctorStatus, DoctorCheck, DoctorFlags
    │   └── scan.ts                   # ScanOptions, ScanResult, ScannedSymbol*,
    │                                   ScannedFileSymbols, ScanFileJsonOutput
    ├── commands/                       # reserved placeholder (1:1 rule)
    │   ├── audit-functions.ts          # kosong — JSDoc header only
    │   ├── doctor.ts                   # kosong — JSDoc header only
    │   ├── log.ts                      # kosong — JSDoc header only
    │   └── scan-file.ts                # kosong — JSDoc header only
    └── flags/                          # reserved placeholder (rule: ada proposal di docs/id/flags/)
        ├── folder.ts                   # kosong — JSDoc header only
        ├── limit.ts                    # kosong — JSDoc header only
        ├── save.ts                     # kosong — JSDoc header only
        └── print.ts                    # kosong — JSDoc header only
```

> **Catatan:** folder `commands/` dan `flags/` di tiap kategori
> berisi file placeholder (kosong, JSDoc header saja) yang dibuat
> sesuai rule 1:1 — bukan berarti logika sudah dipindah dari
> `shared/`. Logika domain & konstanta tetap di `shared/`;
> file di `commands/`/`flags/` hanya reservasi nama untuk masa depan.

## 3. Mapping File Lama → File Baru

### `src/functions/` (semua ke subfolder)

| File saat ini | Tujuan | Alasan |
|---|---|---|
| `functions/ensure-zhi-dir.ts` | `functions/shared/` | dipakai oleh `doctor`, `audit`, `scan:file` → utilitas bersama |
| `functions/output-dir.ts` | `functions/shared/` | dipakai oleh semua handler yang perlu `saveJsonFile` → utilitas bersama |
| `functions/scan.ts` | `functions/shared/` | dipakai oleh `audit:functions` & `scan:file` → logika bersama |
| `functions/log.ts` | `functions/shared/` | dipakai oleh `zhi log` (tambah dipanggil dari `cli/index.ts`) → logika bersama |
| `functions/audit-rules.ts` | `functions/shared/` | logika domain `audit:functions` — bukan 1:1 nama command, tetap `shared/` |
| `functions/audit-targets.ts` | `functions/shared/` | penentuan target audit — bukan 1:1 nama command, tetap `shared/` |
| `functions/doctor-checks.ts` | `functions/shared/` | logika domain `doctor` — bukan 1:1 nama command, tetap `shared/` |
| `functions/parse-flags.ts` | `functions/shared/` | parser global flag — tidak ada proposal `docs/id/flags/parse-flags.md`, jadi tetap `shared/` |

> **Rule 1:1 di `flags/`** — file masuk `{functions|constants|types}/flags/`
> **hanya** jika ada proposal `docs/id/flags/<base-name>.md`. Proposal
> flag yang ada saat ini: `folder.md`, `limit.md`, `print.md`, `save.md`.
> Karena tidak ada `parse-flags.md`, `parse-flags.ts` masuk `shared/`.
> Contoh valid di masa depan: bila proposal `--folder` diimplementasi
> sebagai modul terpisah, `flags/folder.ts` valid.
>
> **Rule 1:1 di `commands/`** — file masuk `{functions|constants|types}/commands/`
> **hanya** jika base name-nya (tanpa `.ts`) persis sama dengan file
> di `cli/commands/`. Nama command saat ini: `audit-functions`, `doctor`,
> `log`, `scan-file`. Karena `audit-rules.ts` ≠ `audit-functions.ts`,
> `doctor-checks.ts` ≠ `doctor.ts`, dst. — semuanya masuk `shared/`.

### `src/constants/` (semua ke subfolder)

| File saat ini | Tujuan | Alasan |
|---|---|---|
| `constants/exit-codes.ts` | `constants/shared/` | dipakai oleh semua handler (dispatch, error mapping) → konstanta bersama |
| `constants/gitignore-entries.ts` | `constants/shared/` | dipakai oleh audit/scan untuk filtering → konstanta bersama |
| `constants/log-limits.ts` | `constants/shared/` | batas log yang dipakai `functions/shared/log.ts` → konstanta bersama |
| `constants/scan.ts` | `constants/shared/` | konstanta default spesifik `scan:file` & `audit:functions` — bukan 1:1 nama command, tetap `shared/` |

### `src/types/` (semua ke subfolder)

| File saat ini | Tujuan | Alasan |
|---|---|---|
| `types/cli.ts` | `types/shared/` | `CliFlags` dipakai oleh `cli/index.ts` (dispatch) → tipe bersama |
| `types/gitignore.ts` | `types/shared/` | `GitignoreSpec` dipakai oleh `constants/shared/gitignore-entries.ts` |
| `types/log.ts` | `types/shared/` | `LogEntry`/`LogSubFlags` dipakai oleh `functions/shared/log.ts` & `cli/commands/log.ts` |
| `types/audit.ts` | `types/shared/` | spesifik `audit:functions` — bukan 1:1 nama command, tetap `shared/` |
| `types/doctor.ts` | `types/shared/` | spesifik `doctor` — bukan 1:1 nama command, tetap `shared/` |
| `types/scan.ts` | `types/shared/` | spesifik `scan:file` & `audit:functions` (shared antar keduanya) |

> **Rule 1:1 di `types/`** — sama: file masuk `types/commands/` hanya jika
> namanya persis sama dengan nama file di `cli/commands/`
> (mis. `scan-file.ts`, `audit-functions.ts`). Karena `scan.ts` ≠
> `scan-file.ts` dan `audit.ts` ≠ `audit-functions.ts`, semuanya tetap `shared/`.
> Placeholder file di `types/commands/` (`audit-functions.ts`, `doctor.ts`,
> `log.ts`, `scan-file.ts`) dibuat kosong sesuai rule 1:1; logika tipe
> sesungguhnya tetap di `types/shared/`.

## 4. Aturan Dependensi (import graph)

```
cli/  ──→  functions/{shared,commands,flags}
cli/  ──→  constants/{shared,commands,flags}
cli/  ──→  types/{shared,commands,flags}

functions/commands/  ──→  functions/shared/       ✓
functions/commands/  ──→  constants/shared/       ✓
functions/commands/  ──→  types/shared/           ✓
functions/commands/  ──✗──→ functions/flags/   ✗  (flags bukan logika domain)

functions/flags/     ──→  types/flags/          ✓
functions/flags/     ──→  types/shared/           ✓
functions/flags/     ──✗──→ functions/shared/     ✗  (parser tidak butuh logika)
functions/flags/     ──✗──→ functions/commands/ ✗

functions/shared/      ──→  constants/shared/       ✓
functions/shared/      ──→  types/shared/           ✓
functions/shared/      ──✗──→ constants/commands/ ✗  (shared tidak tahu command)
functions/shared/      ──✗──→ types/commands/     ✗  (shared tidak tahu command)
functions/shared/      ──✗──→ functions/flags/    ✗  (shared tidak depend pada parser)

constants/*          ──→  types/*               ✓  (type-only import)
constants/*          ──✗──→ functions/*         ✗  (konstanta tidak memanggil fungsi)

types/*              ──✗──→ (import apa pun runtime) ✗  (type-only module)
```

**Prinsip utama:**
- Dependensi selalu mengalir **dari spesifik ke umum** (`commands → shared`,
  `cli → semua`). `shared/` tidak boleh pernah import modul
  `commands/` atau `flags/`.
- Saat ini `functions/commands/`, `constants/commands/`,
  `types/commands/`, dan semua folder `flags/` hanya berisi file
  placeholder kosong (JSDoc header, tidak ada export), sehingga
  aturan di atas berlaku sebagai constraint preventif.

## 5. Aturan Penamaan

1. **kebab-case** untuk nama file: `scan-file.ts`, `exit-codes.ts`,
   `parse-flags.ts` — bukan camelCase.
2. **Rule 1:1 untuk `commands/`** — file masuk
   `{functions|constants|types}/commands/` **hanya** jika base name-nya
   (tanpa `.ts`) **persis sama** dengan nama file di `cli/commands/`.
   - Nama command saat ini: `audit-functions`, `doctor`, `log`, `scan-file`
   - Jadi `functions/commands/scan-file.ts` valid, tapi
     `functions/commands/scan.ts` **tidak valid** (bukan 1:1) → masuk `shared/`
   - Jika satu command di masa depan butuh modul domain terpisah, beri
     nama yang persis sama dengan file command-nya (mis.
     `cli/commands/scan-file.ts` + `functions/commands/scan-file.ts`)
3. **Rule 1:1 untuk `flags/`** — file masuk
   `{functions|constants|types}/flags/` **hanya** jika ada proposal
   `docs/id/flags/<base-name>.md`.
   - Proposal yang ada saat ini: `folder.md`, `limit.md`, `print.md`, `save.md`
   - Jadi `flags/folder.ts` valid **jika** modulnya dibuat;
     `flags/parse-flags.ts` **tidak valid** (tidak ada proposal
     `parse-flags.md`) → masuk `shared/`
   - Bila di masa depan ada proposal flag baru (mis. `docs/id/flags/paths.md`),
     barulah file `flags/paths.ts` boleh dibuat
4. Nama export **PascalCase** untuk tipe, **camelCase** untuk
   fungsi/const.
5. Tipe di `types/` wajib `export interface` atau `export type` —
   tidak boleh ada `export const` (kecuali `as const` object seperti
   `ExitCode` di `constants/`).

## 6. Migrasi (langkah kerja)

> **Status: sudah dieksekusi** (commit `541efef`, `106ec5f`) —
> bagian ini adalah catatan proses; langkah 1–8 sudah selesai.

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
      ada; saat ini `audit-functions.ts`, `doctor.ts`, `log.ts`, `scan-file.ts`
      → semua ada di `cli/commands/` → lulus)
- [x] Verifikasi rule 1:1 di `flags/` — setiap file di
      `{functions|constants|types}/flags/` punya proposal
      `docs/id/flags/<base-name>.md` yang sesuai
      (verifikasi: `folder.ts`, `limit.ts`, `save.ts`, `print.ts`
      → semua proposal ada di `docs/id/flags/` → lulus)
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

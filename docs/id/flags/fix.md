# Proposal: `--fix` — Auto-Repair Structural Warnings in `zhi health`

> Status: **PROPOSAL** — belum diimplementasikan.
> Dibuat: 2026-12-22. Diupdate: 2026-12-22 (sinkronisasi nama
> daftar flag: `FLAG_BASE_NAMES` → `IMPLEMENTED_FLAGS` +
> `COMING_FLAGS`, sesuai state Fix #11).
> Bergantung pada: `zhi health` (Fix #11) dan `src/constants/shared/commands.ts`
> + `flags.ts` (keduanya sudah berisi — Fix #11, commit `50892b2`).

## 1. Konteks

`zhi health` menghasilkan `warn` untuk `cmd-orphan` (file di
`cli/commands/` tanpa counter-pair di `functions/commands/`) —
saat ini satu-satunya `warn` nyata di repo: `audit-functions.ts`.
Selain itu, `constants/commands/` punya 3 gap: `audit-functions`,
`health`, `init` ada di `COMMAND_BASE_NAMES` tapi modulnya belum
ada di `constants/commands/` (hanya `doctor`, `log`, `scan-file`).
Contoh: `init` sudah ada di daftar `COMMAND_BASE_NAMES`
(`src/constants/shared/commands.ts`) tapi tidak ada file
`src/constants/commands/init.ts`. Demikian pula `fix` ada di
`COMING_FLAGS` (`src/constants/shared/flags.ts`) tapi tidak ada
modul `functions/flags/fix.ts` / `constants/flags/fix.ts` /
`types/flags/fix.ts` — karena `fix` memang belum diimplementasi
(proposal inilah yang membuatnya masuk `COMING_FLAGS`).
Solusinya sederhana: buat modul placeholder kosong dengan JSDoc
header, sesuai `src-structure.md` §9 ("file placeholder sengaja
dipertahankan agar rule 1:1 bisa diverifikasi secara statis").

Flag `--fix` di `zhi health` otomatis membuat file
`src/{functions|constants|types}/{commands|flags}/*.ts` yang
belum ada, berdasarkan daftar base-name di
`src/constants/shared/commands.ts` (`COMMAND_BASE_NAMES`) &
`src/constants/shared/flags.ts` (`IMPLEMENTED_FLAGS` +
`COMING_FLAGS`). Kedua daftar ini sudah terisi sejak Fix #11
(bukan lagi 0 byte — lihat §4 untuk bentuk terkini).

Catatan: `cmd-orphan` sendiri hanya memverifikasi
`functions/commands/` — jadi `warn`-nya hilang saat
`functions/commands/audit-functions.ts` dibuat, bukan saat
`constants/commands/` di-*gap-fill* (yang terakhir tidak
mengubah status `cmd-orphan`).

## 2. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Apakah `--fix` tersedia di subcommand lain? | **Tidak** — hanya `zhi health`. `--fix` adalah bagian dari *perbaikan struktur*, bukan efek-samping data seperti `--save`. |
| 2 | File apa saja yang ditulis? | Hanya modul placeholder di `src/{functions,constants,types}/{commands,flags}/*.ts` yang ada di daftar `shared/commands.ts` & `shared/flags.ts` tapi isinya masih kosong (0 byte) atau hanya JSDoc header tanpa export. File yang sudah berisi logika nyata **tidak disentuh**. |
| 3 | Apa yang ditulis di tiap file? | JSDoc header + komentar "reserved placeholder" + export kosong, sesuai `src-structure.md` §2 catatan placeholder. Bentuknya di §3. |
| 4 | Apakah `--fix` mengubah `shared/commands.ts` & `shared/flags.ts`? | **Ya** — satu kali, saat implementasi (bagian dari §4): isi daftar base-name berdasarkan kondisi terkini `src/`. Setelah itu, `--fix` hanya membaca keduanya, tidak menulis ulang. |
| 5 | Apakah `--fix` mengubah exit code? | **Tidak** — `--fix` adalah *efek samping tambahan* seperti `--save`; exit code tetap mengikuti hasil cek (keputusan #4 `health.md`: ada `error` → 1, `warn`/`skip`/`ok` → 0). |
| 6 | Apakah `--fix` bisa digabung dengan `--print`/`--save`? | **Ya** — independen: `--fix` menulis file, `--print`/`--save` mengontrol stdout/file JSON. `zhi health --fix --save` = perbaiki lalu simpan laporan. |
| 7 | Apakah `--fix` bersifat idempoten? | **Ya** — menjalankan `--fix` dua kali menghasilkan byte identik; tidak ada timestamp, run-id, atau field yang berubah antar-run (aturan determinism, pola sama dengan `zhi init` keputusan #12). |
| 8 | Apakah `--fix` butuh konfirmasi? | **Tidak di v1** — user yang mengetik `--fix` sudah eksplisit meminta perubahan. Jika ada file yang akan di-*overwrite*, `--fix` menolak dengan `error` (exit 1) dan pesan daftar file yang tidak kosong. |
| 9 | Apakah `--fix` mem-*warn* bila tidak ada file yang perlu dibuat? | **Ya** — satu baris `ok` di laporan: `[ok] fix 0 file(s) to create`. |

## 3. Bentuk JSDoc Placeholder

Untuk tiap base name `X` di `commands.ts`, tulis di
`src/functions/commands/X.ts` (juga di `constants/commands/X.ts` &
`types/commands/X.ts` bila belum ada, sesuai daftar §4):

```ts
/**
 * Placeholder for `zhi <command>` — reserved module
 * (docs/id/src-structure.md §2: "file placeholder sengaja
 * dipertahankan agar rule 1:1 bisa diverifikasi secara statis").
 *
 * Filled in when the domain logic for `zhi <command>` is split out
 * of its handler. No runtime values until then.
 */

export {};
```

Untuk base name `X` di `flags.ts`, tulis di
`src/functions/flags/X.ts` (juga `constants/flags/X.ts` &
`types/flags/X.ts`):

```ts
/**
 * Placeholder for the `--X` flag (docs/id/flags/X.md).
 * Reserved until the flag's behaviour is implemented.
 */

export {};
```

- File yang sudah berisi logika nyata (bukan kosong / bukan hanya
  JSDoc + `export {}`) **tidak di-*overwrite*** — `--fix` mencetak
  `[skip] fix X.ts already has content` dan melanjutkan.
- Nama file tetap kebab-case; tidak ada file baru selain yang ada di
  daftar.

## 4. Daftar Base-Name di `shared/commands.ts` & `shared/flags.ts`

Berdasarkan `ls` `src/` di commit `50892b2`:

**`src/constants/shared/commands.ts`** (diisi sebagai bagian dari
implementasi flag ini):

```ts
export const COMMAND_BASE_NAMES = [
  "audit-functions",
  "doctor",
  "health",
  "init",
  "log",
  "scan-file",
] as const;
```

**`src/constants/shared/flags.ts`** (bentuk setelah Fix #11,
2026-12-22 — dua daftar, bukan satu `FLAG_BASE_NAMES`):

```ts
export const IMPLEMENTED_FLAGS = [
  "folder", "limit", "print", "save",
] as const;

export const COMING_FLAGS: readonly ComingFlag[] = [
  { flag: "fix", comingFlag: "docs/id/flags/fix.md (proposal — zhi health --fix)" },
] as const;
```

`--fix` membaca **kedua** daftar ini: `IMPLEMENTED_FLAGS` untuk
modul flag yang sudah ada (→ `[skip]` bila isinya logika nyata),
`COMING_FLAGS` untuk modul yang perlu direservasi dulu.
`COMMAND_BASE_NAMES` & (`IMPLEMENTED_FLAGS` + `COMING_FLAGS`)
bersama adalah sumber kebenaran tunggal bagi `--fix`
(manipulasi daftar = menambah/menghapus modul yang akan dibuat
placeholder-nya).

### Contoh konkret (state repo terkini, 2026-12-22)

| Daftar | Base name | Modul yang dibuat `--fix` | Status terkini |
|---|---|---|---|
| `COMMAND_BASE_NAMES` | `init` | `functions/commands/init.ts`, `constants/commands/init.ts`, `types/commands/init.ts` | `constants/commands/init.ts` & `functions/commands/init.ts` **belum ada** → dibuat placeholder; `types/` sudah ada → `[skip]` |
| `COMMAND_BASE_NAMES` | `audit-functions` | `constants/commands/audit-functions.ts` | **belum ada** → dibuat placeholder (`functions/` & `types/` sudah ada sejak Fix #4 → `[skip]`) |
| `COMMAND_BASE_NAMES` | `health` | `constants/commands/health.ts` | **belum ada** → dibuat placeholder (`functions/` & `types/` sudah ada sejak Fix #11 → `[skip]`) |
| `COMMAND_BASE_NAMES` | `doctor`, `log`, `scan-file` | modul di ketiga kategori | semua sudah ada & berisi logika nyata → `[skip]`, tidak disentuh |
| `COMING_FLAGS` (`fix`) | `fix` | `functions/flags/fix.ts`, `constants/flags/fix.ts`, `types/flags/fix.ts` | **belum ada** (hanya proposal) → dibuat placeholder |
| `IMPLEMENTED_FLAGS` | `folder`, `limit`, `print`, `save` | modul di ketiga kategori | sudah ada & berisi logika nyata → `[skip]` |

> **Catatan sinkronisasi**: daftar di `shared/commands.ts` &
> `shared/flags.ts` adalah *deklarasi* — tidak otomatis terisi.
> Bila base name baru ditambahkan (mis. `init` baru saja masuk
> `COMMAND_BASE_NAMES`), modul placeholder-nya belum tentu ada di
> `constants/commands/`/`types/commands/` (atau `functions/`/
> `constants/`/`types/` untuk flag). `--fix` memang menutup gap
> itu — itulah tujuannya. Tapi `zhi health` (tanpa `--fix`) akan
> menghasilkan `warn` untuk modul yang belum ada sampai `--fix`
> dijalankan atau modul dibuat manual.

> **Catatan `COMING_FLAGS`**: `fix` sendiri adalah *coming flag*
> (proposal, belum diimplementasi handler-nya). `--fix` tetap
> membuat placeholder `functions/flags/fix.ts` dst. berdasarkan
> `COMING_FLAGS` — placeholder bukan pengganti implementasi,
> hanya reservasi modul agar rule 1:1 `flags/` (ada proposal
> `docs/id/flags/fix.md` ↔ ada modul di `*/flags/`) terpenuhi
> secara statis. Implementasi nyata datang kemudian; placeholder
> akan di-*overwrite* saat itu (deteksi "logika nyata" §7).

## 5. Perilaku Rinci

**Default (tanpa `--fix`)**: tidak ada file yang ditulis — perilaku
`zhi health` tidak berubah.

**Dengan `--fix`**:

1. Baca `COMMAND_BASE_NAMES` dari `shared/commands.ts`.
2. Untuk tiap base name, pastikan `functions/commands/<name>.ts`,
   `constants/commands/<name>.ts`, dan `types/commands/<name>.ts`
   ada; bila file belum ada → tulis JSDoc placeholder (§3). Bila
   ada tapi kosong / hanya JSDoc + `export {}` → tulis ulang (isi
   baru = isi lama, idempoten). Bila ada dan berisi logika nyata →
   `[skip]` + `warn` (bukan `error`), lanjut.
3. Ulangi untuk `COMING_FLAGS` + `IMPLEMENTED_FLAGS` di
   `functions/flags/`, `constants/flags/`, `types/flags/`.
   Catatan: `IMPLEMENTED_FLAGS` (`folder`, `limit`, `print`,
   `save`) sudah punya modul berisi logika nyata di ketiga
   kategori → semua `[skip]`. Yang benar-benar dibuat hanya
   modul `fix` dari `COMING_FLAGS`.
4. Cetak hasil ke stdout (mode teks) sebagai bagian dari laporan
   `zhi health` normal — tidak ada output terpisah.
5. Exit code: `OK` (0) bila 0 `error`; `FAIL` (1) bila ada `error`
   (mis. salah tulis file karena izin). `warn` tidak memengaruhi
   exit code.

**Contoh eksekusi di state repo terkini (2026-12-22):**

```
[zhi health --fix]
  [ok]    fix created functions/commands/init.ts
  [ok]    fix created constants/commands/init.ts
  [skip]  fix types/commands/init.ts already has content
  [ok]    fix created constants/commands/audit-functions.ts
  [skip]  fix functions/commands/audit-functions.ts already has content
  [skip]  fix types/commands/audit-functions.ts already has content
  [ok]    fix created constants/commands/health.ts
  [skip]  fix functions/commands/health.ts already has content
  [skip]  fix types/commands/health.ts already has content
  [skip]  fix functions/commands/doctor.ts already has content
  ... (doctor/log/scan-file × 3 kategori → [skip])
  [ok]    fix created functions/flags/fix.ts
  [ok]    fix created constants/flags/fix.ts
  [ok]    fix created types/flags/fix.ts
  [skip]  fix functions/flags/folder.ts already has content
  ... (folder/limit/print/save × 3 kategori → [skip])
  8 file(s) created, 16 file(s) skipped
```

## 6. Dampak terhadap Kode

| File | Aksi |
|---|---|
| `src/constants/shared/commands.ts` | Sudah berisi `COMMAND_BASE_NAMES` (Fix #11, 2026-12-22) — `--fix` hanya membaca, tidak menulis. |
| `src/constants/shared/flags.ts` | Sudah berisi `IMPLEMENTED_FLAGS` & `COMING_FLAGS` (Fix #11, 2026-12-22) — `--fix` hanya membaca, tidak menulis. |
| `src/cli/commands/health.ts` | Tambah `fix: boolean` di `HealthFlags`; `parseHealthArgs` mengenali `--fix`; setelah `runHealthChecks()`, panggil `runFix(root, flags.fix)` bila `flags.fix === true`; hasil fix di-campur ke daftar `HealthCheck[]` sebelum output. |
| `src/functions/commands/health.ts` | Tambah `runFix(root: string, baseNames: …): HealthCheck[]` — fungsi per-file yang membaca daftar, menulis placeholder bila kosong, `[skip]` bila sudah berisi. I/O `fs.writeFileSync` terbatas di fungsi ini (modul domain boleh menulis — aturan §4 `src-structure.md` hanya melarang *import dari* `flags/`, bukan I/O tulis). |
| `src/types/commands/health.ts` | Tambah `fix: boolean` di `HealthFlags`. |
| `docs/id/commands/health.md` | Tambah `--fix` ke tabel §2 keputusan #7 (ubah jadi "Ya, v1"); §4 matriks flag; §5 dampak kode; §8 DoD. |
| `docs/id/flags/fix.md` | Proposal ini. |

> **Catatan penempatan**: `runFix` hidup di
> `functions/commands/health.ts` (bukan `shared/`) karena hanya
> dimiliki `zhi health` — rule 1:1 `commands/` tetap terpenuhi.

## 7. Keterbatasan v1

- Tidak ada `--fix <group>` — semua modul di kedua daftar
  diperbaiki sekaligus.
- Tidak membuat file di luar `src/{functions,constants,types}/{commands,flags}/` —
  bila ada base name yang perlu modul di `shared/`, itu out-of-scope.
- Deteksi "sudah berisi logika nyata" berbasis heuristik:
  file > **1 baris** ATAU mengandung `export function`/`export const`
  (bukan parsing AST `typescript`, cukup string-search). File yang
  sengaja kosong (0 byte / 1 baris kosong) dianggap perlu diisi.
  Bentuk placeholder acuan: JSDoc 8 baris + `export {};`
  (contoh nyata: `src/types/flags/folder.ts`, 279 byte, commit
  `106ec5f`).
- Tidak mem-*git commit* file yang dibuat — user tetap commit
  manual (atau `zhi sync` v2 akan mengisi bagian ini).

## 8. Definition of Done

- `zhi health --fix` di repo commit `50892b2`:
  - `shared/commands.ts` & `shared/flags.ts` berisi daftar §4
    (sebelumnya 0 byte — ini *bagian dari* implementasi, bukan
    pre-condition).
  - `constants/commands/` di-*gap-fill*: `audit-functions.ts`,
    `health.ts`, `init.ts` dibuat placeholder (base names ada di
    `COMMAND_BASE_NAMES` tapi modulnya belum ada di
    `constants/commands/`).
  - `types/commands/audit-functions.ts` **sudah ada** (JSDoc:
    "Type-only module: no runtime values" — sejak implementasi
    `audit:functions` v1, Fix #4); `--fix` tidak menyentuh,
    `[skip]` di output.
  - Tiap base name di `COMMAND_BASE_NAMES` & (`IMPLEMENTED_FLAGS`
    + `COMING_FLAGS`) sudah punya modul placeholder di ketiga
    kategori (`functions/`, `constants/`, `types/`).
- `cmd-orphan` tetap `warn` untuk `audit-functions` pasca `--fix`
  — cek ini hanya verifikasi `functions/commands/`, bukan
  `constants/commands/`; gap-fill `constants/commands/` tidak
  mengubah status `cmd-orphan`. `warn` hilang saat
  `functions/commands/audit-functions.ts` dibuat sebagai bagian
  dari domain `audit:functions` v2.
- Re-run `zhi health --fix` → byte identik (idempoten), exit 0.
- `zhi health --fix --save` → `.output/health.json` berisi hasil
  pasca-fix: 31 `ok` + 1 `warn` (`cmd-orphan`, lihat di atas) +
  1 `skip`, pesan saved di stderr.
- `zhi health --fix --unknown` → exit 2 (USAGE).
- `zhi --fix health` → exit 2 (flag tak dikenal global, konsisten
  pola `doctor`/`init`).
- Tidak ada file selain yang di-list §5 yang dibuat/diubah.
- `tsc --noEmit` + `npm run build` (postbuild-check) tetap hijau.

# Proposal: `--fix` — Auto-Repair

> Status: **TERIMPLEMENTASI** di dua subcommand (2026-12-22/23):
> - `zhi health --fix` — auto-repair structural warnings (proposal asli,
>   2026-12-22, Fix #11).
> - `zhi ts-functions --fix` — pipeline apply 2 tahap untuk temuan audit
>   `ts-functions`: rewriter deterministik (`function-prefix` rename +
>   `jsdoc-tags` JSDoc insert, tanpa LLM) + LLM untuk sisa temuan `warn`
>   (skip bila `AI_API_KEY` absen). Detail di
>   `docs/id/proposals/commands/ts-functions.md` §4b. **Menggantikan
>   subcommand `zhi ai fix-ts-functions` yang sudah dihapus**
>   (domain `zhi-ai`, `docs/id/ai/proposals/commands/test.md`; subcommand lama `zhi-cli ai fix-ts-functions` dihapus 2026-12-23).
>
> Dibuat: 2026-12-22. Diupdate: 2026-12-22 (sinkronisasi nama
> daftar flag: `FLAG_BASE_NAMES` → `IMPLEMENTED_FLAGS` +
> `COMING_FLAGS`, sesuai state Fix #11). Diupdate: 2026-12-23
> (`--fix` di `zhi ts-functions` live, menggantikan
> `zhi ai fix-ts-functions`).
> Bergantung pada: `zhi health` (Fix #11) dan `src/constants/shared/commands.ts`
> + `flags.ts` (keduanya sudah berisi — Fix #11, commit `50892b2`).

## 1. Konteks

`zhi health` menghasilkan `warn` untuk `cmd-orphan` (file di
`cli/commands/` tanpa counter-pair di `functions/commands/`) —
saat ini satu-satunya `warn` nyata di repo: `ts-functions.ts`.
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
`functions/commands/ts-functions.ts` dibuat, bukan saat
`constants/commands/` di-*gap-fill* (yang terakhir tidak
mengubah status `cmd-orphan`).

## 2. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Apakah `--fix` tersedia di subcommand lain? | **Tidak** — hanya `zhi health`. `--fix` adalah bagian dari *perbaikan struktur*, bukan efek-samping data seperti `--save`. |
| 2 | File apa saja yang ditulis? | Modul placeholder di `src/{functions,constants,types}/{commands,flags}/*.ts` yang ada di daftar `COMMAND_BASE_NAMES` (`shared/commands.ts`) dan di `COMING_FLAGS` + `IMPLEMENTED_FLAGS` **yang punya proposal `docs/id/proposals/flags/<name>.md`** (`shared/flags.ts`). File yang sudah ada (apa pun isinya — placeholder JSDoc, logika nyata, apa pun) **tidak disentuh** → `[skip]`. Flag tanpa proposal (mis. `ext`, `force`, `paths`, `root`, `since`) tidak dapat modul baru — membuat placeholder justru menambah pelanggaran `flag-1to1-*`. |
| 3 | Apa yang ditulis di tiap file? | JSDoc header + komentar "reserved placeholder" + export kosong, sesuai `src-structure.md` §2 catatan placeholder. Bentuknya di §3. |
| 4 | Apakah `--fix` mengubah `shared/commands.ts` & `shared/flags.ts`? | **Ya** — satu kali, saat implementasi (bagian dari §4): isi daftar base-name berdasarkan kondisi terkini `src/`. Setelah itu, `--fix` hanya membaca keduanya, tidak menulis ulang. |
| 5 | Apakah `--fix` mengubah exit code? | **Tidak** — `--fix` adalah *efek samping tambahan* seperti `--save`; exit code tetap mengikuti hasil cek (keputusan #4 `health.md`: ada `error` → 1, `warn`/`skip`/`ok` → 0). |
| 6 | Apakah `--fix` bisa digabung dengan `--print`/`--save`? | **Ya** — independen: `--fix` menulis file, `--print`/`--save` mengontrol stdout/file JSON. `zhi health --fix --save` = perbaiki lalu simpan laporan. |
| 7 | Apakah `--fix` bersifat idempoten? | **Ya** — menjalankan `--fix` dua kali menghasilkan byte identik; tidak ada timestamp, run-id, atau field yang berubah antar-run (aturan determinism, pola sama dengan `zhi init` keputusan #12). |
| 8 | Apakah `--fix` butuh konfirmasi? | **Tidak di v1** — user yang mengetik `--fix` sudah eksplisit meminta perubahan. `--fix` tidak pernah menulis ke file yang sudah ada, jadi tidak ada risiko overwrite — bila file sudah ada, `[skip]` dan lanjut. |
| 9 | Apakah `--fix` mem-*warn* bila tidak ada file yang perlu dibuat? | **Ya** — satu baris `ok` di laporan: `[ok] fix 0 file(s) to create`. |

## 3. Bentuk JSDoc Placeholder

Untuk tiap base name `X` di `commands.ts`, tulis di
`src/functions/commands/X.ts` (juga di `constants/commands/X.ts` &
`types/commands/X.ts` bila belum ada, sesuai daftar §4):

```ts
/**
 * Placeholder for `zhi <command>` — reserved module
 * (docs/id/proposals/src-structure.md §2: "file placeholder sengaja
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
 * Placeholder for the `--X` flag (docs/id/proposals/flags/X.md).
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
  { flag: "fix", comingFlag: "docs/id/proposals/flags/fix.md (proposal — zhi health --fix)" },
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
| `COMMAND_BASE_NAMES` | `init` | `functions/commands/init.ts`, `constants/commands/init.ts`, `types/commands/init.ts` | `constants/commands/init.ts` **belum ada** → dibuat placeholder; `functions/` & `types/` sudah ada → `[skip]` |
| `COMMAND_BASE_NAMES` | `audit-functions` | modul di ketiga kategori | `constants/commands/ts-functions.ts` **belum ada** → dibuat; `functions/` dibuat (placeholder baru); `types/` sudah ada → `[skip]` |
| `COMMAND_BASE_NAMES` | `health` | modul di ketiga kategori | `constants/commands/health.ts` **belum ada** → dibuat; `functions/` & `types/` sudah ada → `[skip]` |
| `COMMAND_BASE_NAMES` | `doctor`, `log`, `scan-file` | modul di ketiga kategori | `constants/commands/doctor.ts` **belum ada** → dibuat; sisanya sudah ada → `[skip]` |
| `COMING_FLAGS` (`fix`) | `fix` | `functions/flags/fix.ts`, `constants/flags/fix.ts`, `types/flags/fix.ts` | **belum ada** (hanya proposal) → dibuat placeholder |
| `IMPLEMENTED_FLAGS` (punya proposal) | `folder`, `limit`, `print`, `save` | modul di ketiga kategori | sudah ada → `[skip]` |
| `IMPLEMENTED_FLAGS` (tanpa proposal) | `ext`, `force`, `paths`, `root`, `since` | — | **tidak dibuat** — membuat modul flag tanpa proposal justru melanggar `flag-1to1-*` |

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
> `docs/id/proposals/flags/fix.md` ↔ ada modul di `*/flags/`) terpenuhi
> secara statis. Implementasi nyata datang kemudian dan
> mengganti isi placeholder saat domain logic-nya dipecah dari
> handler (rule 1:1 tetap terjaga).

> **Catatan filter proposal**: `IMPLEMENTED_FLAGS` berisi flag
> yang sudah di-parse oleh minimal satu handler (`ext`, `force`,
> `folder`, `limit`, `paths`, `print`, `root`, `save`, `since`),
> tapi hanya 4 yang punya proposal `docs/id/proposals/flags/<name>.md`
> (`folder`, `limit`, `print`, `save`). `--fix` hanya membuat
> modul untuk flag yang punya proposal — membuat
> `functions/flags/ext.ts` dst. tanpa proposal baru akan
> menambah pelanggaran `flag-1to1-*`, bukan menghapusnya.

## 5. Perilaku Rinci

**Default (tanpa `--fix`)**: tidak ada file yang ditulis — perilaku
`zhi health` tidak berubah.

**Dengan `--fix`** (2 fase):

**Fase 1 — Quarantine file liar:**
Untuk setiap file di `src/{functions,constants,types}/{commands,flags}/*.ts`
yang base name-nya **bukan** anggota `COMMAND_BASE_NAMES` (untuk
`commands/`) atau bukan anggota `IMPLEMENTED_FLAGS` ∪ `COMING_FLAGS` ∪
proposals (untuk `flags/`), rename file tersebut dengan prefix `_`
mis. `src/types/flags/test.ts` → `src/types/flags/_test.ts`).
File ber-`_` menghasilkan `warn` (bukan `error`) di check berikutnya —
sudah terquarantine, tinggal review manual. Rename idempoten: file
ber-prefix `_` tidak di-rename ulang.

**Fase 2 — Create placeholders:**
1. Baca `COMMAND_BASE_NAMES` dari `shared/commands.ts`.
2. Untuk tiap base name, pastikan `functions/commands/<name>.ts`,
   `constants/commands/<name>.ts`, dan `types/commands/<name>.ts`
   ada; bila file belum ada → tulis JSDoc placeholder (§3). Bila
   file sudah ada (apa pun isinya) → `[skip]`, lanjut. File yang
   sudah ada tidak pernah di-*overwrite* (keputusan #2 & #8).
3. Ulangi untuk `COMING_FLAGS` + `IMPLEMENTED_FLAGS` **yang punya
   proposal `docs/id/proposals/flags/<name>.md`** di `functions/flags/`,
   `constants/flags/`, `types/flags/`. Flag tanpa proposal
   (`ext`, `force`, `paths`, `root`, `since`) dilewati — membuat
   modul baru untuk flag tanpa proposal justru menambah pelanggaran
   `flag-1to1-*`. Catatan: `IMPLEMENTED_FLAGS` yang punya proposal
   (`folder`, `limit`, `print`, `save`) sudah punya modul di ketiga
   kategori → semua `[skip]`. Yang benar-benar dibuat hanya modul
   `fix` dari `COMING_FLAGS`.
4. Cetak hasil ke stdout (mode teks) sebagai bagian dari laporan
   `zhi health` normal — tidak ada output terpisah.
5. Exit code: `OK` (0) bila 0 `error`; `FAIL` (1) bila ada `error`
   (mis. salah tulis file karena izin). `warn` tidak memengaruhi
   exit code.

**Contoh eksekusi di state repo terkini (2026-12-22):**

```
[zhi health --fix]
  [ok]    fix created src/functions/commands/ts-functions.ts
  [ok]    fix created src/constants/commands/ts-functions.ts
  [skip]  fix src/types/commands/ts-functions.ts already exists
  [skip]  fix src/functions/commands/doctor.ts already exists
  [ok]    fix created src/constants/commands/doctor.ts
  ...
  [ok]    fix created src/constants/commands/health.ts
  [ok]    fix created src/constants/commands/init.ts
  [skip]  fix src/constants/commands/log.ts already exists
  [skip]  fix src/constants/commands/ts-scan.ts already exists
  [ok]    fix created src/functions/flags/fix.ts
  [ok]    fix created src/constants/flags/fix.ts
  [ok]    fix created src/types/flags/fix.ts
  [skip]  fix src/functions/flags/folder.ts already exists
  ... (folder/limit/print/save × 3 kategori → [skip])
  37 ok · 2 warn · 0 error · 27 skip
```

## 6. Dampak terhadap Kode

| File | Aksi |
|---|---|
| `src/constants/shared/commands.ts` | Sudah berisi `COMMAND_BASE_NAMES` (Fix #11, 2026-12-22) — `--fix` hanya membaca, tidak menulis. |
| `src/constants/shared/flags.ts` | Sudah berisi `IMPLEMENTED_FLAGS` & `COMING_FLAGS` (Fix #11, 2026-12-22) — `--fix` hanya membaca, tidak menulis. |
| `src/functions/commands/health.ts` | Tambah `fix: boolean` di `HealthFlags`; `parseHealthArgs` mengenali `--fix`; setelah `runHealthChecks()`, panggil `runFix(root, flags.fix)` bila `flags.fix === true`; hasil fix di-campur ke daftar `HealthCheck[]` sebelum output. (Sejak Fix #19 handler di `functions/`, bukan `cli/`.) |
| `src/functions/commands/health.ts` | Tambah `runFix(root: string, baseNames: …): HealthCheck[]` — fungsi per-file yang membaca daftar, menulis placeholder bila kosong, `[skip]` bila sudah berisi. I/O `fs.writeFileSync` terbatas di fungsi ini (modul domain boleh menulis — aturan §4 `src-structure.md` hanya melarang *import dari* `flags/`, bukan I/O tulis). |
| `src/types/commands/health.ts` | Tambah `fix: boolean` di `HealthFlags`. |
| `docs/id/proposals/flags/health.md` | Tambah `--fix` ke tabel §2 keputusan #8 (ubah jadi "Ya, v1"); §4 matriks flag; §5 dampak kode; §8 DoD. |
| `docs/id/proposals/flags/fix.md` | Proposal ini. |

> **Catatan penempatan**: `runFix` hidup di
> `functions/commands/health.ts` (bukan `shared/`) karena hanya
> dimiliki `zhi health` — rule 1:1 `commands/` tetap terpenuhi.

## 7. Keterbatasan v1

- Tidak ada `--fix <group>` — semua modul di kedua daftar
  diperbaiki sekaligus.
- Tidak membuat file di luar `src/{functions,constants,types}/{commands,flags}/` —
  bila ada base name yang perlu modul di `shared/`, itu out-of-scope.
- Kondisi skip = **keberadaan file** (bukan inspeksi isi): file yang
  sudah ada — placeholder JSDoc, logika nyata, apa pun — tidak
  pernah ditulis ulang. Konsekuensi: `--fix` tidak bisa
  *memperbarui* placeholder lama jadi bentuk §3; bila bentuk
  placeholder berubah, file lama tetap apa adanya sampai diganti
  manual. Deteksi sederhana ini sengaja lebih aman daripada
  heuristik string-search (risiko overwrite logika nyata = hilangnya
  kerja, bukan hanya ganti komentar).
- Tidak mem-*git commit* file yang dibuat — user tetap commit
  manual (atau `zhi sync` v2 akan mengisi bagian ini).
- File terquarantine (prefix `_`) **tidak** dihapus oleh `--fix`
  — hanya di-rename. User harus hapus atau register manual
  (tambah ke `shared/flags.ts` / `shared/commands.ts` + buat
  proposal) setelah review.
- `hyg-kebab` akan `warn` untuk file ber-`_` prefix (bukan
  kebab-case) — ini by design, sinyal bahwa file itu belum
  di-resolve.
- `zhi create-flag` / `zhi create-command` (proposal di
  `docs/id/proposals/commands/create-command.md`,
  `docs/id/proposals/commands/create-flag.md`) me-scaffold file placeholder secara
  langsung — `--fix` tidak perlu dijalankan lagi untuk command/flag
  yang di-scaffold oleh command tersebut. `--fix` tetap berguna
  untuk gap-fill base name yang sudah ada di `COMMAND_BASE_NAMES`
  atau `IMPLEMENTED_FLAGS`/`COMING_FLAGS` tapi modulnya belum
  dibuat.

## 8. Definition of Done

- `zhi health --fix` di repo commit `50892b2`:
  - `shared/commands.ts` & `shared/flags.ts` berisi daftar §4
    (sebelumnya 0 byte — ini *bagian dari* implementasi, bukan
    pre-condition).
  - `constants/commands/` di-*gap-fill*: `ts-functions.ts`,
    `health.ts`, `init.ts` dibuat placeholder (base names ada di
    `COMMAND_BASE_NAMES` tapi modulnya belum ada di
    `constants/commands/`).
  - `types/commands/ts-functions.ts` **sudah ada** (JSDoc:
    "Type-only module: no runtime values" — sejak implementasi
    `ts-functions` v1, Fix #4); `--fix` tidak menyentuh,
    `[skip]` di output.
  - `--fix` tidak membuat modul `*/flags/` untuk flag tanpa
    proposal (mis. `ext`, `force`, `paths`, `root`, `since`) —
    `flag-1to1-*` tetap melaporkan flag tersebut sebagai
    *belum punya modul*, bukan menambah pelanggaran baru.
  - Tiap base name di `COMMAND_BASE_NAMES` sudah punya modul di
    ketiga kategori (`functions/`, `constants/`, `types/`); tiap
    flag di `COMING_FLAGS` + `IMPLEMENTED_FLAGS` yang punya
    proposal `docs/id/proposals/flags/<name>.md` juga sudah punya modul di
    ketiga kategori.
- `cmd-orphan` tetap `warn` untuk `audit-functions` pasca `--fix`
  — cek ini hanya verifikasi `functions/commands/`, bukan
  `constants/commands/`; gap-fill `constants/commands/` tidak
  mengubah status `cmd-orphan`. `warn` hilang saat
  `functions/commands/ts-functions.ts` dibuat sebagai bagian
  dari domain `ts-functions` v2.
- Re-run `zhi health --fix` → byte identik (idempoten), exit 0.
- `zhi health --fix --save` → `.output/health.json` berisi hasil
  pasca-fix: 31 `ok` + 1 `warn` (`cmd-orphan`, lihat di atas) +
  1 `skip`, pesan saved di stderr.
- `zhi health --fix --unknown` → exit 2 (USAGE).
- `zhi --fix health` → exit 2 (flag tak dikenal global, konsisten
  pola `doctor`/`init`).
- Tidak ada file selain yang di-list §5 yang dibuat/diubah.
- `tsc --noEmit` + `npm run build` (postbuild-check) tetap hijau.

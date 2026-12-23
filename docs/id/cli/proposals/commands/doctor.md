# Proposal: `zhi-cli doctor` — Environment Diagnostics

> Status: **PROPOSAL** — belum diimplementasikan.
> Dibuat: 2026-12-21.

## 1. Ringkasan

`zhi-cli doctor` adalah subcommand **diagnosis** yang memeriksa prasyarat lingkungan
untuk menjalankan zhi-cli dengan benar, dan melaporkan hasilnya sebagai daftar
cek berstatus. Mirip `brew doctor` / `nvm doctor`: bukan command produksi,
melainkan alat "apa yang salah di mesin ini?".

Command ini **hanya membaca/memeriksa** — tidak mengubah state apa pun
(tidak menulis `.zhi/`, tidak menulis `.output/`, tidak menjalankan build).
Ia menjawab satu pertanyaan: **"apakah zhi-cli bisa berjalan dengan sehat di
lingkungan ini, dan kalau tidak, apa yang salah?"**

## 2. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Apakah `zhi-cli doctor` mengubah state? | **Tidak** — pure read/diagnostics. Tidak menulis file apa pun. (Sesuai "perintah efek-samping" vs "hasil data"; doctor meng-*amati*, bukan *berbuat*.) |
| 2 | Apakah `zhi-cli doctor` tercatat di `.zhi/log.json`? | **Ya** — ia tetap sebuah `zhi <command>`, jadi auto-append log berlaku seperti command lain (bukan efek samping *dari* doctor, tapi mekanisme global zhi). |
| 3 | Output default? | **Teks** — satu baris per cek, prefix status, siap di-grep (lihat §4). |
| 4 | Output `--print`? | **JSON** — array objek cek (lihat §4 "Dukungan flag `--print` & `--save`"), konsisten dengan pola `--print` per-subcommand di `docs/id/proposals/flags/print.md`. |
| 5 | `zhi-cli doctor` dukung `--save`? | **Ya, v1** — hasil diagnosis adalah *data* yang bermakna untuk disimpan (mirip `ts-scan`), mengikuti aturan `docs/id/proposals/flags/save.md` → `.output/doctor.json`. |
| 6 | Exit code `zhi-cli doctor`? | **0** bila *semua* cek lulus **atau** hanya ada `warn`. **1 (FAIL)** bila ada cek `error` (lingkungan memang tidak sehat). `--print`/`--save` tidak mengubah exit code (aturan `--print` §2 keputusan #4 & `--save` §2 keputusan #5). |
| 7 | Cek apa saja? | Daftar di §3 — dikelompokkan: runtime, build tooling, project layout, optional. |
| 8 | Apakah ada flag `--fix`? | **Tidak** — `--fix` hanya dimiliki `zhi-cli health` (proposal `docs/id/proposals/flags/fix.md`; `COMING_FLAGS` di `src/constants/shared/flags.ts` merujuk ke situ). `doctor` hanya mendiagnosis; perbaiki manual atau lewat command lain. Lihat juga `COMMAND_FLAG_MATRIX` di `src/constants/shared/commands.ts` (baris `doctor`: hanya `print` & `save` dikenal, tidak ada entri `fix`). |

## 3. Daftar Cek (Checks)

Setiap cek mengembalikan salah satu status:

- ✅ `ok` — prasyarat terpenuhi
- ⚠️ `warn` — tidak ideal tapi zhi-cli tetap jalan
- ❌ `error` — prasyarat inti tidak terpenuhi (menyebabkan exit 1)
- ⏭️ `skip` — tidak relevan / tak bisa diuji di lingkungan ini

| Kelompok | Cek | Kondisi `ok` | Kondisi `error`/`warn` |
|---|---|---|---|
| **Runtime** | Node version | `process.version` major ≥ 22 | `< 22` → `error` (ENV_GUARD territory) |
| | Node engine field | `engines.node` di `package.json` cocok runtime | tak ditemukan / tak cocok → `warn` |
| **Build tooling** | `node_modules/` | ada, dan memuat `typescript` | tak ada → `warn` (tidak bisa build), ada tapi tak ada `typescript` → `error` |
| | `typescript` versi | versi terpasang ≥ `devDependencies` di `package.json` | lebih tua → `warn` |
| | `tsc` tersedia | `node_modules/.bin/tsc` ada | tak ada → `error` (build mustahil) |
| **Project layout** | `package.json` | ada di root project | tak ada → `error` |
| | `"type": "module"` | nilai `"module"` | nilai lain / tak ada → `error` (ESM wajib, lihat AGENTS.md) |
| | `tsconfig.json` | ada di root | tak ada → `error` |
| | `src/cli/` | folder ada | tak ada → `warn` (belum ada entry) |
| | `dist/` | ada & memuat `cli/index.js` | tak ada → `warn` (build belum pernah) |
| | `dist/cli/index.js` shebang | baris pertama `#!/usr/bin/env node` | tak ada / salah → `warn` (postbuild-check akan gagal) |
| | `templates/` | folder ada (bila dipakai) | tak ada → `skip` |
| | `.output/` | ada, atau bisa dibuat (write test) | tak bisa dibuat → `warn` (butuh untuk `--save`) |
| **State** | `.zhi/` | ada / bisa dibuat | tak bisa → `warn` (log tak bisa ditulis) |
| | `AGENTS.md` | ada di root | tak ada → `warn` (konvensi agen hilang) |
| | `.gitignore` | memuat `.zhi/` & `.output/` | salah satu / keduanya tak ada → `warn` |

Cek bersifat **aditif & tahan-gagal**: satu cek yang gagal **tidak**
menghentikan cek lain — semua dijalankan, lalu diringkas. Cek yang tak bisa
dieksekusi (mis. `templates/` tak relevan) ditandai `skip`, bukan `error`.

## 4. Bentuk Output

### Default (teks)

Satu baris per cek, format:

```
  [ok]    Node version           24.14.0 (need >= 22)
  [ok]    node_modules           typescript 5.7.2 present
  [warn]  dist/                  missing (run: npm run build)
  [ok]    package.json           "type": "module"
  ...
----------------------------------------
  8 ok · 1 warn · 0 error · 1 skip
zhi-cli doctor: 1 warning, environment is usable.
```

- Prefix bracket 4 kolom rata (`[ok]`, `[warn]`, `[error]`, `[skip]`) —
  siap di-grep dengan `^\s*\[error\]` untuk cek yang gagal.
- Baris ringkasan + konklusi di akhir.
- **stdout** hanya berisi daftar cek (bersih); pesan konklusi juga ke
  stdout (ini command *hasil*, bukan *data pipe*), stderr untuk error fatal
  bila tak bisa mulai sama sekali.

### Dukungan flag `--print` & `--save`

| Flag | Berfungsi di `zhi-cli doctor`? | Efek |
|---|---|---|
| `--print` | Ya | stdout diganti array JSON `DoctorCheck[]` |
| `--save` | Ya | hasil JSON (identik `--print`) ditulis ke `.output/doctor.json`, overwrite |

**Parser lokal.** Sesuai keputusan per-subcommand di `print.md` §3 dan
`save.md` §3, kedua flag di-parse oleh parser lokal `zhi-cli doctor`
(`parseDoctorArgs`, §5), **bukan** oleh `parse-flags.ts` global.
Konsekuensi: `zhi --print doctor` / `zhi --save doctor` (flag di depan
subcommand) → exit 2 (USAGE), flag tidak dikenal di level global —
perilaku yang sama seperti `--print` sejak Fix #1.

**Matriks kombinasi.**

| Kombinasi | stdout | `.output/doctor.json` | stderr | exit |
|---|---|---|---|---|
| (tanpa flag) | daftar cek teks | — | — | 0 / 1* |
| `--print` | JSON | — | — | 0 / 1* |
| `--save` | daftar cek teks | ditulis | `[zhi-cli doctor] saved .output/doctor.json (N checks)` | 0 / 1* |
| `--print --save` | JSON (≡ isi file) | ditulis | pesan saved | 0 / 1* |

\* Exit code ditentukan hasil cek (§2 keputusan #6: ada `error` → 1,
`warn`/`skip`/`ok` → 0) dan **tidak dipengaruhi** oleh flag (aturan global
`--print` §2 keputusan #4, `--save` §2 keputusan #5).

**Aturan channel** (mengikuti `print.md` §4 & `save.md` §4):

- Saat `--print`, stdout 100% `JSON.parse()`-able — tidak ada prefix
  `[zhi-cli doctor]` atau baris lain yang tercampur.
- Saat default (teks), pesan sukses `--save` tetap ke **stderr**; stdout
  hanya berisi baris-per-cek + ringkasan.
- Kegagalan `--save` (error filesystem, tak ada project root) → exit 1
  (FAIL), pesan ke stderr; daftar cek tetap dicetak sesuai flag yang ada.

**Flag tak dikenal.** Flag di luar `--print`/`--save` (mis. `--json`,
`--fix`, `--limit`) masuk `unknown` → exit 2 (USAGE), dengan pesan:

```
[zhi-cli doctor] Unknown option(s): <…>
  Usage: zhi-cli doctor [--print] [--save]
```

### `--print` (JSON)

Array objek, bentuknya:

```json
[
  { "id": "node-version", "status": "ok",    "detail": "24.14.0 (need >= 22)" },
  { "id": "dist",         "status": "warn",  "detail": "missing (run: npm run build)" },
  { "id": "templates",    "status": "skip",  "detail": "not present" }
]
```

| Field | Tipe | Keterangan |
|---|---|---|
| `id` | `string` | Slug cek (stabil, untuk diff oleh agen/CI) |
| `status` | `"ok" \| "warn" \| "error" \| "skip"` | Hasil cek |
| `detail` | `string` | Pesan manusia-readable (versi, path, dsb.) |

JSON dicetak `JSON.stringify(data, null, 2)`, stdout 100% parseable
(aturan `--print` §4 `print.md`).

### `--save`

Menulis isi JSON yang sama ke `.output/doctor.json` (nama tetap, overwrite;
aturan `save.md` §4), pesan sukses ke stderr.

## 5. Dampak terhadap Kode

| File | Aksi |
|---|---|
| `src/functions/commands/doctor.ts` (baru) | Handler: `parseDoctorArgs` (mengenal `--print`, `--save`) + `runChecks()` + `handleDoctor(argv): Promise<ExitCode>`; kumpulan cek sebagai fungsi pure-per-cek yang menerima context (`cwd`, `process.version`) dan mengembalikan `DoctorCheck[]`. Pola sama dengan `ts-scan.ts`. |
| `src/types/commands/doctor.ts` (baru) | `type DoctorStatus = "ok" \| "warn" \| "error" \| "skip"`; `interface DoctorCheck { id, status, detail }`; `interface DoctorFlags { print, save, unknown }`. |
| `src/cli/index.ts` | Tambah `case "doctor"` → `handleDoctor(subcommandArgs)`. |
| `src/functions/flags/save.ts` | Dipakai untuk `--save` (helper `saveJsonFile`; sudah ada sejak `--save` diimplementasi — sebelumnya `src/functions/core/output-dir.ts`, dipindah & diganti nama saat restrukturisasi `flags/`). |
| `docs` | Proposal ini + entri `docs/id/proposals/flags/print.md`/`save.md` (§4) yang menambahkan `zhi-cli doctor` ke tabel subcommand. |

> Catatan: cek "node_modules" & "versi typescript" dibaca via
> `node:fs`/`readFile`, bukan `require` — sesuai aturan "pure utility, no I/O
> state" di `src/functions/` tetap berlaku karena I/O-nya terbatas fs
> read-only (mirip `scan.ts` & `log.ts`).

## 6. Keterbatasan v1

- Tidak ada `--fix` — hanya mendiagnosis; solusi berupa pesan `detail`
  (mis. "run: npm install", "run: npm run build").
- Cek filesystem dibatasi root project (via `findProjectRoot`) + `process`;
  tidak memeriksa global npm, PATH sistem, atau platform khusus.
- Cek `node_modules/typescript versi` membandingkan string versi
  sederhana (major.minor) — bukan full semver resolution.
- Tidak memeriksa `dist/` secara mendalam (hanya kehadiran + shebang),
  karena `postbuild-check.mjs` sudah tugas itu di build time.
- Tidak ada `--save` ke path custom (nama tetap `.output/doctor.json`),
  sesuai batas v1 `save.md`.

## 7. Arah v2

- `--fix` — jalankan perbaiki otomatis untuk `warn` tertentu
  (mis. `npm install`, `npm run build`) dengan konfirmasi; `error` tetap
  manual.
- `--save <path>` custom (mengikuti `save.md` §7).
- Cek tambahan: git tersedia & repo clean, `git status` untuk
  "ada perubahan belum di-commit", versi `zod` sesuai dependensi.
- Opsi `--json` eksplisit sebagai alias `--print` (konsistensi antar flag).
- CI hook: `zhi-cli doctor --print | CI-checker` — exit 1 bila ada `error`.

## 8. Definition of Done

- `zhi-cli doctor` menjalankan seluruh cek §3, cetak daftar teks dengan
  prefix status rata, baris ringkasan `N ok · N warn · N error · N skip`,
  dan konklusi.
- Exit code `0` bila `error`-nya = 0 (ada `warn` masih 0); exit `1` bila
  ada minimal 1 `error`.
- `zhi-cli doctor --print` menghasilkan array `DoctorCheck[]` yang
  100% `JSON.parse()`-able di stdout.
- `zhi-cli doctor --save` menulis `.output/doctor.json` (isi identik `--print`),
  pesan sukses di stderr.
- `zhi-cli doctor --print --save` → stdout JSON ≡ isi file.
- Tidak ada file lain yang dibuat/diubah oleh `zhi-cli doctor` (selain
  `.zhi/log.json` via mekanisme global log, dan `.output/doctor.json`
  bila `--save`).
- `zhi-cli doctor` dengan environment sehat (semua `ok`/`skip`) → exit 0;
  dengan `dist/` dihapus (1 `warn`) → exit 0; dengan `"type"` bukan
  `module` (1 `error`) → exit 1.
- `tsc --noEmit` + `npm run build` (postbuild-check) tetap hijau.

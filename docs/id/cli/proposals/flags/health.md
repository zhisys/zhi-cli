# Proposal: `--health` — Verifikasi Kepatuhan Struktur `src/` terhadap `src-structure.md`

> Status: **TERIMPLEMENTASI** (v1, 2026-12-22) — semula sebagai subcommand
> `zhi health`; sejak 2026-12-24 dipindahkan ke flag `--health` pada
> `zhi doctor` (command `health` dihapus, digantikan `doctor`).
> Dibuat: 2026-12-22. Diupdate: 2026-12-24 (proposal pindah dari
> `proposals/commands/health.md` ke `proposals/flags/health.md`; command
> `health` → flag `--health` di `doctor`).
>
> **State awal (divalidasi 2026-12-22, commit `6eabecb`):**
> Seluruh aturan §3 `src-structure.md` terpenuhi di `src/`:
> 10 subfolder ada, rule 1:1 `commands/` & `flags/` bersih, dependensi
> import sesuai graf §4, `tsconfig.json` & `package.json` sesuai
> `AGENTS.md`. `zhi health` di commit ini → 31 entri
> (30 `ok` + 0 `warn` + 1 `skip` `dep-cli-any`), exit 0.
> Setelah implementasi (Fix #11): 33 entri (31 `ok` + 1 `warn`
> `cmd-orphan` untuk `audit-functions` + 1 `skip`), exit 0.
> (Lihat DoD §8 baris pertama.)

## 1. Ringkasan

`zhi doctor --health` adalah mode **verifikasi struktur statis** pada
command `zhi doctor` yang memeriksa apakah layout `src/` masih mematuhi
aturan yang terdokumentasi di `docs/id/cli/proposals/src-structure.md`
(§1–§5), serta aturan `tsconfig`/`package.json` yang dikunci `AGENTS.md`,
dan melaporkan hasilnya sebagai daftar cek berstatus.

**Mengapa flag pada `doctor`, bukan command terpisah?**
Sebagian cek `health` memang tumpang-tindih dengan
`src/functions/commands/doctor.ts` (`checkTsConfig` — hanya
*keberadaan* file, bukan isi; `checkTypeModule`, `checkDistShebang`,
`checkSrcCli`). Setelah command `health` digantikan `doctor` (2026-12-24),
verifikasi struktur menjadi **mode tambahan** pada `doctor`, bukan
command sendiri:

1. **Satu pintu diagnosis.** `doctor` = diagnosis mesin + struktur
   sumber kode. Tanpa `--health`, `doctor` hanya memeriksa lingkungan
   (runtime + tooling) — perilaku lama tak berubah. Dengan `--health`,
   `doctor` menjalankan kelompok cek struktur `src/` (§3).
2. **Sifat `error` tetap terpisah.** Error lingkungan (fix:
   `npm install`, build ulang) dan error struktur (fix: keputusan
   manusia — pindahkan file, buat proposal flag, atau perbarui dokumen)
   dilaporkan di kelompok cek yang berbeda, sehingga pesan dan exit code
   tetap bisa dibaca sebagai "lingkungan tidak sehat" vs "struktur
   bergeser dari `src-structure.md`".

**Mengapa bukan `zhi ts-functions`?** `ts-functions`
memeriksa *isi* modul (aturan per-function/per-file, regex v1)
di satu folder (`--folder`); `zhi doctor --health` memeriksa *penempatan &
dependensi antar modul* di seluruh `src/` + `docs/id/cli/proposals/flags/`
(out-of-scope `audit`). `hyg-kebab` memang tumpang-tindih dengan
aturan `file-kebab-case` di `audit-rules.ts` §(a) — sengaja
dipertahankan di `--health` agar cek struktur tetap self-contained
(tanpa bergantung pada `--folder`), duplikasi dihapus v2 (§7)
bila `ts-functions` v2 memakai AST yang sama.

Sebagai perbandingan:

| | `zhi doctor` (tanpa `--health`) | `zhi doctor --health` |
|---|---|---|
| Apa yang diperiksa | Lingkungan: Node, `node_modules`, tooling, file root | Struktur `src/`: penempatan modul, dependensi import, rule 1:1, flag proposals, `tsconfig` |
| Sumber kebenaran | Prasyarat runtime | `docs/id/cli/proposals/src-structure.md` + `AGENTS.md` |
| Frekuensi | Sebelum kerja di mesin baru | Setiap commit/PR yang menyentuh `src/` |
| Audiens utama | Manusia yang memperbaiki mesin | Agen/CI (output `--json`/`--print`), review kepatuhan |

Mode `--health` **hanya membaca** — tidak mengubah state apa pun (tidak
menulis `.zhi/` kecuali mekanisme log global, tidak menulis
`.output/` kecuali `--save`, tidak menjalankan build/typecheck). Ia
menjawab satu pertanyaan: **"apakah `src/` mematuhi
`src-structure.md`, dan aturan mana yang dilanggar?"**

Pemeriksaan v1 **statis**: `node:fs` (readdir, readFile) + regex
terhadap import statement + parse `tsconfig.json`. Tanpa parsing AST,
tanpa eksekusi `tsc` — pola sama dengan `ts-functions` v1
(§1 `docs/id/cli/proposals/commands/ts/functions.md`).

## 2. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Apakah `zhi doctor --health` mengubah state? | **Tidak** — pure read/analysis. Tidak menulis apa pun selain `.output/health.json`/`.output/health.txt` (bila `--save`) dan `.zhi/log.json` (mekanisme log global, bukan efek dari `--health`). |
| 2 | Apakah `zhi doctor --health` mendukung `--print`? | **Ya** — stdout diganti teks P1 (fokus LLM), konsisten pola `--print` per-subcommand di `docs/id/cli/proposals/flags/print.md` §2 keputusan #1–#4 (v3, Fix #35). |
| 3 | Apakah `zhi doctor --health` mendukung `--json`? | **Ya** — stdout diganti compact JSON `HealthCheck[]`, konsisten pola `--json` di `docs/id/cli/proposals/flags/json.md` §2 keputusan #2 (v3, Fix #35). `--json` menang bila digabung `--print`. |
| 4 | Apakah `zhi doctor --health` mendukung `--save`? | **Ya** — hasil ditulis ke `.output/health.txt` (default/`--print`) atau `.output/health.json` (`--json`), overwrite; pesan sukses ke stderr (aturan `docs/id/cli/proposals/flags/save.md` §2, ekstensi ikut flag format — Fix #35). `--health` menghasilkan *data* (laporan kepatuhan), sehingga masuk cakupan `--save` — bukan efek-samping murni seperti `log clear`. |
| 5 | Exit code? | **0** bila tak ada cek `error`. **1 (FAIL)** bila ada ≥1 cek `error` (ada `warn` tetap 0 — `warn` hanya sinyal, bukan pelanggaran). `--print`/`--json`/`--save` tidak mengubah exit code. Bila `--health` tidak diberikan, exit code mengikuti cek lingkungan `doctor` (`doctor.md` §2 keputusan #6). |
| 6 | Cek apa saja? | 6 kelompok di §3: (a) struktur folder, (b) rule 1:1 commands, (c) rule 1:1 flags, (d) dependensi import, (e) kepatuhan `tsconfig`/`package.json`, (f) hygiene nama file. |
| 7 | Apakah ada flag selektif (`--only`, `--skip`)? | **Tidak di v1** — semua aturan dijalankan sekaligus. Masuk v2 (§7). |
| 8 | Apakah `--health` perlu `--fix`? | **Ya, v1 (coming flag)** — `--fix` otomatis membuat file placeholder di `src/{functions,constants,types}/commands/` berdasarkan `COMMAND_BASE_NAMES` (`src/constants/shared/commands.ts`), dan di `src/{functions,constants,types}/flags/` berdasarkan `COMING_FLAGS` (`src/constants/shared/flags.ts` — flag yang masih proposal, modul placeholder-nya dibuat). File yang sudah berisi logika nyata tidak di-*overwrite* (`[skip]`). Idempoten; exit code tidak berubah. Detail: `docs/id/cli/proposals/flags/fix.md`. `error` tetap manual (memerlukan keputusan arsitektur). |
| 9 | Apakah rule 1:1 commands punya pengecualian? | **Tidak** — `COMMAND_DOMAIN_ALLOWLIST = []` (kosong). `audit-rules.ts` & `audit-targets.ts` (domain `ts-functions`) sudah dipindah ke `functions/shared/` (Fix #13) karena bukan 1:1 nama dengan `cli/commands/` — sesuai rule `src-structure.md` §5.2: modul bukan command → masuk `shared/`. |
| 10 | Allow-list di mana? | Hardcoded di `src/cli/functions/commands/health.ts` sebagai `const COMMAND_DOMAIN_ALLOWLIST: readonly string[] = []` (kosong sejak Fix #13) — keputusan arsitektur, bukan deteksi otomatis. Mekanisme tetap ada untuk exception di masa depan. |
| 11 | Apakah `zhi doctor --health` perlu `skip` di exit code? | **Tidak di v1** — `skip` hanya untuk cek yang tak relevan di lingkungan ini (mis. folder `templates/` tak ada di `src/`). Exit code tetap 0/1/2 (USAGE) sesuai `AGENTS.md` table. |

## 3. Daftar Cek (6 Kelompok)

Setiap cek mengembalikan salah satu status:

- ✅ `ok` — aturan terpenuhi
- ⚠️ `warn` — tidak ideal, tapi tidak melanggar aturan inti
- ❌ `error` — aturan dilanggar (menyebabkan exit 1)
- ⏭️ `skip` — tidak relevan / tak bisa diuji di lingkungan ini

Cek bersifat **aditif & tahan-gagal**: satu `error` tidak menghentikan
cek lain — semua dijalankan, lalu diringkas.

### 3.1 Struktur Folder

Mengverifikasi struktur target §2 `src-structure.md`:

| Cek id | Cek | `ok` | `error` / `warn` |
|---|---|---|---|
| `layout-cli` | `src/cli/index.ts` + `src/cli/commands/` ada | kedua ada | `index.ts` tak ada → `error`; folder `commands/` tak ada → `warn` |
| `layout-func` | `src/functions/{shared,commands,flags}/` ada | ketiga ada | salah satu / semua tak ada → `error` (struktur inti) |
| `layout-const` | `src/constants/{shared,commands,flags}/` ada | ketiga ada | `shared/` tak ada → `error`; `commands/`/`flags/` tak ada → `warn` |
| `layout-types` | `src/types/{shared,commands,flags}/` ada | ketiga ada | `shared/` tak ada → `error`; `commands/`/`flags/` tak ada → `warn` |
| `layout-no-unknown` | tidak ada subfolder tak dikenal di `src/` (di luar `functions/`, `constants/`, `types/`, `cli/`, `ai/`) | hanya kategori + domain terdaftar di `DOMAINS` (`health.ts`: `["cli", "ai"]`) | folder lain (mis. `core/`, `utils/`) → `error` (struktur §2 tidak mengizinkannya). Domain `zhi-ai` terdaftar sebagai `src/ai/` (lihat `DOMAINS` di `src/cli/functions/commands/health.ts`; proposal `docs/id/ai/proposals/commands/{init,test}.md`) |

### 3.2 Rule 1:1 di `commands/`

Aturan §5 #2 `src-structure.md`: file di `{functions|constants|types}/commands/`
hanya sah bila base name-nya **persis sama** dengan file di
`src/cli/commands/`, ATAU masuk allow-list domain (note di bawah).

| Cek id | Cek | `error` |
|---|---|---|
| `cmd-1to1-fn` | tiap file di `functions/commands/` → ada di `cli/commands/` **atau** di allow-list | base name `X` tak ada di `cli/commands/` dan tak di allow-list → `error` |
| `cmd-1to1-const` | tiap file di `constants/commands/` → ada di `cli/commands/` | base name `X` tak ada di `cli/commands/` → `error` (tidak ada allow-list di `constants/` — konstanta domain `ts-functions` saat ini di `constants/commands/ts-scan.ts`, nama sah 1:1 dengan `cli/commands/ts-scan.ts`) |
| `cmd-1to1-types` | tiap file di `types/commands/` → ada di `cli/commands/` | base name `X` tak ada di `cli/commands/` → `error` |
| `cmd-orphan` | file di `cli/commands/` tanpa counter-pair di `functions/commands/` | ada `cli/commands/X.ts` tapi tidak ada `functions/commands/X.ts` → `warn` (bukan `error`: handler boleh self-contained; `src-structure.md` §2 mengharuskan modul placeholder — jadi `warn` mengingatkan untuk menambah placeholder. `audit-functions` kini sudah punya placeholder, jadi `warn` hilang) |
| `cmd-excess` | file di `functions/commands/` yang base name-nya **bukan** anggota `COMMAND_BASE_NAMES` (`src/constants/shared/commands.ts`) | file `X` ada di `functions/commands/` tapi `X` tidak ada di `COMMAND_BASE_NAMES` → `error` (memasuki folder `commands/` harus didaftarkan di `shared/commands.ts` — mencegah file liar tanpa deklarasi) |
| `cmd-missing-fn` | base name di `COMMAND_BASE_NAMES` tanpa modul di `functions/commands/` | ada `X` di `COMMAND_BASE_NAMES` tapi tidak ada `functions/commands/X.ts` → `warn` (placeholder dibutuhkan untuk rule 1:1 — sama dengan `cmd-orphan` tapi arah berlawanan: deklarasi ada, modul belum) |
| `cmd-missing-const` | base name di `COMMAND_BASE_NAMES` tanpa modul di `constants/commands/` | ada `X` di `COMMAND_BASE_NAMES` tapi tidak ada `constants/commands/X.ts` → `warn` |
| `cmd-missing-types` | base name di `COMMAND_BASE_NAMES` tanpa modul di `types/commands/` | ada `X` di `COMMAND_BASE_NAMES` tapi tidak ada `types/commands/X.ts` → `warn` |


> **Allow-list** (keputusan #10): `[]` — kosong sejak Fix #13
> (2026-12-22). `audit-rules.ts` & `audit-targets.ts` sudah dipindah
> ke `functions/shared/` karena base name-nya tidak 1:1 dengan
> `cli/commands/ts-functions.ts` (sesuai `src-structure.md` §5.2:
> modul bukan command → masuk `shared/`). Mekanisme allow-list tetap
> di-hardcode di `functions/commands/health.ts` untuk exception di
> masa depan (keputusan arsitektur, bukan konfigurasi runtime).

### 3.3 Rule 1:1 di `flags/`

Aturan §5 #3 `src-structure.md`: file di `{functions|constants|types}/flags/`
hanya sah bila ada proposal `docs/id/cli/proposals/flags/<base-name>.md`.

| Cek id | Cek | `error` / `warn` |
|---|---|---|
| `flag-1to1-fn` | tiap file di `functions/flags/` → ada `docs/id/cli/proposals/flags/X.md` | tak ada proposal → `error` |
| `flag-1to1-const` | tiap file di `constants/flags/` → ada proposal | tak ada proposal → `error` |
| `flag-1to1-types` | tiap file di `types/flags/` → ada proposal | tak ada proposal → `error` |
| `flag-orphan-proposal` | tiap proposal di `docs/id/cli/proposals/flags/` punya ≥1 modul di `*/flags/` | proposal tanpa modul di ketiga kategori → `warn` (placeholder model `src-structure.md` §9 — sah, tapi mengingatkan proposal belum diimplementasi) |
| `flag-excess` | file di `*/flags/` yang base name-nya tidak terdaftar di `IMPLEMENTED_FLAGS` ∪ `COMING_FLAGS` (`src/constants/shared/flags.ts`) dan tidak punya proposal `docs/id/cli/proposals/flags/X.md` | file `X.ts` ada di salah satu `*/flags/` tapi `X` tidak muncul di daftar mana pun → `error` (file liar tanpa deklarasi — mis. `test.ts` yang tidak terdaftar di `shared/flags.ts` dan tidak punya proposal) |
| `flag-missing-fn` | flag di `COMING_FLAGS` ∪ `IMPLEMENTED_FLAGS` tanpa modul di `functions/flags/` | ada `X` di daftar `shared/flags.ts` tapi tidak ada `functions/flags/X.ts` → `warn` |
| `flag-missing-const` | flag di daftar tanpa modul di `constants/flags/` | tidak ada `constants/flags/X.ts` → `warn` |
| `flag-missing-types` | flag di daftar tanpa modul di `types/flags/` | tidak ada `types/flags/X.ts` → `warn` (mis. `fix.ts` dihapus dari `types/flags/` — `COMING_FLAGS` tetap memuat `fix`, tapi modul di `types/` hilang) |

> **`parse-flags.ts`** — sesuai `src-structure.md` §2 & §5 #3,
> `functions/shared/parse-flags.ts` **tidak** masuk `flags/` karena
> tidak ada `docs/id/cli/proposals/flags/parse-flags.md`. Cek `flag-1to1-fn`
> memverifikasi hal ini: jika `parse-flags.ts` muncul di
> `functions/flags/` di masa depan, `zhi doctor --health` akan `error`
> sampai proposal dibuat.

### 3.4 Dependensi Import

Mengverifikasi aturan §4 `src-structure.md` (graf dependensi satu
arah). Deteksi berbasis regex terhadap import statement (bukan AST,
v1):

```
importRegex      = /import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+['"]([^'"]+)['"]/g
sideEffectRegex  = /import\s+['"]([^'"]+)['"]/g
```

Setiap import di-normalisasi relatif terhadap lokasi file
import-nya, lalu di-*match* terhadap larangan:

| Cek id | Larangan (sesuai §4 `src-structure.md`) |
|---|---|
| `dep-shared-no-cmd` | `functions/shared/` tak boleh import dari `functions/commands/` |
| `dep-shared-no-flag` | `functions/shared/` tak boleh import dari `functions/flags/` |
| `dep-cmd-no-flag-fn` | `functions/commands/` tak boleh import dari `functions/flags/` (flags bukan logika domain; helper `--save` dipakai lewat handler, bukan modul domain — lihat §5) |
| `dep-const-no-fn` | `constants/{shared,commands,flags}/` tak boleh import dari `functions/*` (konstanta tidak memanggil fungsi) |
| `dep-types-no-rt` | `types/{shared,commands,flags}/` tak boleh import runtime apa pun — hanya `import type` yang sah; `export const`/`export function`/`export class` di `types/` → `error` (aturan §1 prinsip #5) |
| `dep-types-no-out` | `types/*` tak boleh import keluar (type-only module, tanpa dependensi) |
| `dep-cli-any` | `cli/` boleh import semua — **skip** (cek di-skip secara permanen; aturan §4: `cli` boleh import semua, tidak ada larangan yang perlu diverifikasi. Status selalu `skip`, tidak masuk hitungan cek aktif) |

Setiap pelanggaran → satu baris `error` dengan path file + baris
import yang melanggar. Bila tak ada pelanggaran → `ok` per cek id.

### 3.5 Kepatuhan `tsconfig.json` & `package.json`

Mengunci aturan `AGENTS.md` §TypeScript Rules agar tidak diam-diam
berubah:

| Cek id | Cek | `ok` | `error` / `warn` |
|---|---|---|---|
| `ts-strict` | `tsconfig.compilerOptions.strict === true` | `true` | `false`/tak ada → `error` |
| `ts-verbatim` | `verbatimModuleSyntax === true` | `true` | `false`/tak ada → `error` |
| `ts-modulenext` | `module === "NodeNext"` | `"NodeNext"` | nilai lain → `error` (import `.js` eksplisit bergantung ini) |
| `ts-noImplicitOverride` | `noImplicitOverride === true` | `true` | `false`/tak ada → `warn` |
| `ts-noUncheckedIndexed` | `noUncheckedIndexedAccess === true` | `true` | `false`/tak ada → `warn` |
| `ts-exactOptional` | `exactOptionalPropertyTypes === true` | `true` | `false`/tak ada → `warn` |
| `pkg-esm` | `package.json "type" === "module"` | `"module"` | nilai lain / tak ada → `error` (ESM wajib, `AGENTS.md` §Runtime) |
| `pkg-engines` | `package.json engines.node >= 22` | major ≥ 22 | < 22 / tak ada → `warn` |

`tsconfig.json` dibaca via `JSON.parse` setelah strip komentar
`//` & `/* */` (v1; `tsconfig.json` proyek ini tidak memakai
komentar — bila nanti pakai, parser naik ke JSONC). Tidak
mendukung `extends` chain (v1 mengasumsikan single-file, sesuai §6
keterbatasan).

### 3.6 Hygiene Nama File

| Cek id | Cek | `ok` | `warn` / `error` |
|---|---|---|---|
| `hyg-kebab` | semua file `.ts` di `src/` bernama kebab-case (atau `index.ts` di `cli/`) | semua kebab / `index.ts` | camelCase / PascalCase / snake_case → `warn` (bukan `error`: bisa intentional) |
| `hyg-shebang` | `src/cli/index.ts` baris pertama `#!/usr/bin/env node` | ada | tak ada / salah → `warn` (postbuild-check akan gagal di build, tapi ini cek source — bukan build artifact) |
| `hyg-no-cjs` | tidak ada file `.cjs` / `.cts` di `src/` | tak ada | ada → `error` (`AGENTS.md`: tanpa konversi otomatis `.cjs`/`.cts`) |

## 4. Bentuk Output

### Default (teks)

Satu baris per cek, format:

```
  [ok]    layout-cli              cli/index.ts + cli/commands/ present
  [ok]    layout-func             functions/{shared,commands,flags} present
  [ok]    flag-1to1-fn            4 file(s) in functions/flags/ have proposals in docs/id/cli/proposals/flags/
  [ok]    dep-shared-no-cmd       0 violations (functions/shared → functions/commands)
  [warn]  cmd-orphan              cli/commands/ts-functions.ts has no functions/commands/ts-functions.ts
  [skip]  dep-cli-any             not checked (cli/ may import anything)
  [ok]    ts-strict               strict: true
  ...
----------------------------------------
  31 ok · 1 warn · 0 error · 1 skip
zhi doctor --health: 1 warning, structure is compliant.
```

- Prefix bracket rata (`[ok]`, `[warn]`, `[error]`, `[skip]`) — siap
  di-grep dengan `^\s*\[error\]` untuk cek yang gagal.
- Bila satu cek menghasilkan beberapa temuan (mis. 3 file melanggar
  `cmd-1to1-fn`), cetak satu baris per temuan; `id` sama, `detail`
  berbeda.
- Baris ringkasan + konklusi di akhir, ke stdout.

### Dukungan flag `--health`, `--print`, `--json`, `--save`, & `--fix`

| Flag | Berfungsi di `zhi doctor --health`? | Efek |
|---|---|---|
| `--health` | Ya | Menjalankan kelompok cek struktur §3 (tanpa `--health`, `doctor` hanya cek lingkungan). |
| `--print` | Ya | stdout diganti teks P1 (fokus LLM) `HealthCheck[]` |
| `--json` | Ya | stdout diganti compact JSON `HealthCheck[]` (`--json` menang bila digabung `--print`) |
| `--save` | Ya | hasil ditulis ke `.output/health.txt` (default/`--print`) atau `.output/health.json` (`--json`), overwrite |
| `--fix` | Ya (coming — proposal `docs/id/cli/proposals/flags/fix.md`) | **Fase 1 — quarantine:** file liar di `*/commands/` atau `*/flags/` (base name tak terdaftar di `COMMAND_BASE_NAMES` / `shared/flags.ts` / tak punya proposal) di-rename dengan prefix `_` (mis. `src/types/flags/test.ts` → `_test.ts`) agar mudah dilihat di file browser. File ber-`_` menghasilkan `warn` (bukan `error`) di check berikutnya. **Fase 2 — create placeholders:** buat file placeholder di `src/{functions,constants,types}/commands/` untuk base name di `COMMAND_BASE_NAMES` dan di `src/{functions,constants,types}/flags/` untuk base name di `COMING_FLAGS` + `IMPLEMENTED_FLAGS`-yang-punya-proposal. File yang sudah ada tak disentuh (`[skip]`). Hasil fix di-campur ke laporan `HealthCheck[]` sebelum output. Tidak mengubah exit code (keputusan #5 `fix.md`). Idempoten (keputusan #7 `fix.md`). |

**Parser lokal.** Sesuai keputusan per-subcommand di `print.md` §2
keputusan #1, `save.md` §2 keputusan #1, & `fix.md` §2, flag di-parse
oleh parser lokal `zhi doctor` (`parseDoctorArgs`, §5), **bukan** oleh
`parse-flags.ts` global. Konsekuensi: `zhi --health doctor` /
`zhi --print doctor` / `zhi --save doctor` / `zhi --fix doctor` (flag di
depan subcommand) → exit 2 (USAGE), perilaku sama dengan `doctor` & `init`.

**Matriks kombinasi.**

| Kombinasi | stdout | `.output/health.{txt,json}` | stderr | exit |
|---|---|---|---|---|
| `--health` | daftar cek teks | — | — | 0 / 1* |
| `--health --print` | teks P1 | — | — | 0 / 1* |
| `--health --json` | compact JSON | — | — | 0 / 1* |
| `--health --save` | daftar cek teks | ditulis `.txt` | `[zhi doctor --health] saved .output/health.txt (N checks)` | 0 / 1* |
| `--health --json --save` | compact JSON (≡ isi file) | ditulis `.json` | pesan saved | 0 / 1* |
| `--health --print --json` | compact JSON | — | — | 0 / 1* |
| `--health --fix` | daftar cek teks + baris fix | — | pesan per file | 0 / 1* |
| `--health --fix --save` | daftar cek teks + baris fix | ditulis (isi = pasca-fix) | pesan saved | 0 / 1* |
| `--health --fix --json` | compact JSON (pasca-fix) | — | — | 0 / 1* |
| `--health --fix --json --save` | compact JSON (≡ isi file, pasca-fix) | ditulis | pesan saved | 0 / 1* |

\* Exit code ditentukan hasil cek (keputusan #5: ada `error` → 1,
`warn`/`skip`/`ok` → 0) dan **tidak dipengaruhi** oleh flag
(termasuk `--fix` — keputusan #5 `fix.md`).

**Aturan channel** (mengikuti `print.md` §4 & `save.md` §4):

- Saat `--json`, stdout 100% `JSON.parse()`-able — tidak ada prefix
  `[zhi doctor]` atau baris lain yang tercampur.
- Saat `--print` (teks P1), stdout hanya payload teks P1.
- Saat default (teks), pesan sukses `--save` tetap ke **stderr**.
- Kegagalan `--save` (error filesystem, tak ada project root) → exit 1
  (FAIL), pesan ke stderr; daftar cek tetap dicetak sesuai flag yang ada.

**Flag tak dikenal.** Flag di luar `--health`/`--print`/`--json`/`--save`/`--fix`
(mis. `--only`) masuk `unknown` → exit 2 (USAGE), dengan pesan:

```
[zhi doctor] Unknown option(s): <…>
  Usage: zhi doctor [--health] [--fix] [--print] [--json] [--save]
```

### `--json` (compact JSON)

Array objek, bentuknya:

```json
[
  { "id": "layout-func", "status": "ok", "detail": "functions/{shared,commands,flags} present" },
  { "id": "flag-1to1-fn", "status": "ok", "detail": "4/4 files have proposals in docs/id/cli/proposals/flags/" },
  { "id": "dep-shared-no-cmd", "status": "ok", "detail": "0 violations" }
]
```

| Field | Tipe | Keterangan |
|---|---|---|
| `id` | `string` | Slug cek (stabil, untuk diff oleh agen/CI; satu `id` boleh muncul di beberapa baris bila cek menghasilkan beberapa temuan) |
| `status` | `"ok" \| "warn" \| "error" \| "skip"` | Hasil cek |
| `detail` | `string` | Pesan manusia-readable (path, jumlah, dsb.) |

JSON dicetak `JSON.stringify(data)` (compact single-line, aturan `--json`
§2 `json.md`).

### `--save`

Menulis isi yang sama ke `.output/health.json` (bila `--json`) atau
`.output/health.txt` (bila default/`--print`) — nama tetap, overwrite;
aturan `save.md` §4 (ekstensi ikut flag format, Fix #35), pesan sukses ke
stderr.

## 5. Dampak terhadap Kode

| File | Aksi |
|---|---|
| `src/cli/functions/commands/health.ts` | Modul domain `--health`: `runHealthChecks(root)` + `runFix(root)` + `COMMAND_DOMAIN_ALLOWLIST` + `DOMAINS` (§3.2). I/O terbatas `node:fs` read-only (pola sama dengan `doctor.ts`). Tetap bernama `health.ts` karena mengimplementasikan flag `--health` (`docs/id/cli/proposals/flags/health.md`) — rule 1:1 `flags/` terpenuhi (ada proposal `flags/health.md`). |
| `src/cli/functions/commands/doctor.ts` | Handler `handleDoctor(argv)` menerima `--health`; bila aktif, memanggil `runHealthChecks()` (+ `runFix()` bila `--fix`), menggabungkan hasil ke daftar cek, lalu mencetak/menyimpan dengan format `HealthCheck[]` (§4). Tanpa `--health`, perilaku `doctor` tidak berubah (`doctor.md`). |
| `src/cli/types/commands/health.ts` | `type HealthStatus = "ok" \| "warn" \| "error" \| "skip"`; `interface HealthCheck { id: string; status: HealthStatus; detail: string }`; `interface HealthFlags { print: boolean; json: boolean; save: boolean; fix: boolean }`. |
| `src/cli/constants/shared/commands.ts` | Baris `doctor` di `COMMAND_FLAG_MATRIX` mendapat entri `--health` (dan `--fix` bila diaktifkan); `health` dihapus dari `COMMAND_BASE_NAMES`/`COMMAND_HANDLER_EXPORTS`/matriks (command `health` digantikan `doctor`). |
| `src/cli/constants/shared/flags.ts` | `"health"` masuk `IMPLEMENTED_FLAGS` (flag boolean); `"fix"` sudah ada. |
| `src/cli/functions/flags/health.ts`, `constants/flags/health.ts`, `types/flags/health.ts` | Placeholder modul flag `--health` (rule 1:1 `flags/`). |
| `src/functions/flags/save.ts` | **Tidak berubah** — sudah ada (`saveJsonFile`, `ensureOutputDir`); handler `doctor --health` memanggilnya. Pola preseden (semua via handler di `functions/`, bukan modul domain; sejak Fix #19): `doctor.ts` (`saveJsonFile("doctor.json", checks)`), `log.ts` (`"log.json"`), `ts-scan.ts` (`scanSaveName(...)`), `ts-functions.ts` (`auditSaveName(...)`). |
| `docs/id/cli/proposals/flags/print.md` §4 | Tambah baris `zhi doctor --health` ke tabel bentuk output (default teks = satu cek per baris; `--print` = teks P1 `HealthCheck[]` sesuai `src/types/commands/health.ts`). |
| `docs/id/cli/proposals/flags/save.md` §4 | Tambah baris `zhi doctor --health` ke tabel file tujuan: `.output/health.{txt,json}` berisi `HealthCheck[]` (tanpa suffix — `doctor --health` tidak punya `--folder`). |
| `docs/id/cli/proposals/commands/doctor.md` | Tambah `--health` ke daftar flag `doctor` (§2) dan §8 DoD. |

> **Catatan penempatan** (sesuai `docs/id/cli/proposals/src-structure.md` §1
> prinsip #2): `health.ts` (functions, types, constants) masuk
> `flags/` karena hanya dimiliki flag `--health` — rule 1:1
> terpenuhi (`docs/id/cli/proposals/flags/health.md` ada). Tidak ada
> modul `shared/` baru yang dibutuhkan; regex deteksi import & util
> readdir di-embed di `functions/commands/health.ts` (v1). Bila di
> masa depan `ts-functions` v2 (parsing AST) juga perlu regex
> serupa, saat itulah modul itu dipromosikan ke `shared/` — bukan
> sekarang.

## 6. Keterbatasan v1

- Deteksi import berbasis **regex, bukan AST** — tidak menangkap
  `export * from`, re-export via alias, atau import dinamis
  `import()` yang di-*stringify*. (Target v2: `typescript` compiler
  API, pola sama dengan `ts-functions` v2 §7.)
- `COMMAND_DOMAIN_ALLOWLIST` hardcoded — menambah modul domain baru
  (mis. `doctor-checks.ts` yang dipecah ulang) butuh edit kode,
  bukan konfigurasi.
- `tsconfig.json` dibaca dengan strip-komentar sederhana — tidak
  mendukung `extends` chain (v1 mengasumsikan single-file).
- Tidak ada flag selektif — semua aturan §3 dijalankan sekaligus
  (bukan masalah untuk ukuran `src/` zhi-cli; kalau nanti ada
  monorepo, `--only`/`--skip` masuk v2).
- Tidak memeriksa isi `dist/`, `scripts/`, `templates/`, `handoffs/`,
  atau `CHANGELOG_FIXES.md` — out-of-scope `src-structure.md`.
- `flag-orphan-proposal` hanya `warn`, bukan `error` — placeholder
  model `src-structure.md` §9 sengaja mempertahankan folder
  `commands/`/`flags/` walau kosong; proposal tanpa modul belum
  tentu salah, hanya belum diimplementasi.

## 7. Arah v2

- `--only <group>` / `--skip <group>` — filter aturan
  (`structure`, `1to1-cmd`, `1to1-flag`, `deps`, `tsconfig`,
  `hygiene`). Berguna bila satu kelompok sedang di-refactor dan
  ceknya di-`skip` sementara.
- Parsing AST (`typescript` compiler API) untuk deteksi import yang
  akurat (mendukung `export * from`, alias, dynamic import).
- `--tsconfig <path>` — verifikasi tsconfig alternatif / monorepo.
- `extends` chain di `tsconfig.json` (walk `extends` sampai root).
- CI hook: `zhi doctor --health --json | CI-checker` — exit 1 bila ada
  `error`; diff `.output/health.json` antar-commit (perbandingan
  `id`+`status`).
- Sinkronisasi otomatis dengan `docs/id/cli/proposals/src-structure.md`: bila
  dokumen berubah (aturan baru ditambahkan/dihapus), `zhi doctor --health`
  mem-*warn* cek yang belum terimplementasi (kebalikan dari saat
  ini: aturan baru di dokumen tidak otomatis jadi cek di
  `zhi doctor --health`).
- Integrasi dengan `zhi sync` (v2): validasi pre-commit hook memakai
  output `--health`.

## 8. Definition of Done

- `zhi doctor --health` di repo commit `6eabecb` (state awal, semua aturan
  §3 `src-structure.md` terpenuhi — tervalidasi: 10 subfolder
  ada, rule 1:1 `commands/`/`flags/` bersih, graf dependensi §4
  tak dilanggar, `tsconfig.json`/`package.json` sesuai
  `AGENTS.md`, 5 file `cli/commands/` semua punya counter-pair di
  `functions/commands/`) → 31 entri (30 `ok` + 0 `warn` +
  1 `skip` `dep-cli-any`), exit 0. Setelah implementasi `health`
  sendiri (commit Fix #11, menambah `health.ts` ke 3 kategori):
  33 entri (31 `ok` + 1 `warn` `cmd-orphan`: `audit-functions` +
  1 `skip`), exit 0.
- Cek `ts-*` & `pkg-esm` tidak tumpang-tindih *kegagalan* dengan
  cek lingkungan `zhi doctor`: `doctor.checkTsConfig` hanya memeriksa
  *keberadaan* file (status `warn` bila hilang), `--health`
  memeriksa *isi* (status `error` bila salah flag). `doctor`
  `warn` ≠ `--health` `error` — keduanya boleh jalan bersama tanpa
  saling kontradiksi (DoD baris atas: keduanya exit 0 di
  repo sehat).
- `zhi doctor --health` dengan satu file melanggar (mis.
  `functions/shared/foo.ts` import `functions/commands/bar.ts`) →
  1 baris `error` untuk `dep-shared-no-cmd`, exit 1; cek lain tetap
  dijalankan.
- `zhi doctor --health --json` menghasilkan compact JSON `HealthCheck[]`
  yang 100% `JSON.parse()`-able di stdout.
- `zhi doctor --health --save` menulis `.output/health.txt`, pesan
  sukses di stderr; `zhi doctor --health --json --save` menulis
  `.output/health.json`.
- `zhi doctor --health --json --save` → stdout JSON ≡ isi file.
- `zhi doctor --health --unknown-flag` → exit 2 (USAGE), pesan
  "Unknown option(s)".
- `zhi doctor --health --fix` (coming — `fix.md` §8 DoD) → `constants/commands/`
  di-*gap-fill* (placeholder `ts-functions.ts`, `init.ts`
  bila belum ada); `cmd-orphan` tetap `warn` (cek hanya `functions/commands/`);
  re-run idempoten, exit 0.
- `zhi doctor --health --fix --save` → `.output/health.txt` berisi hasil pasca-fix
  (31 `ok` + 1 `warn` `cmd-orphan` + 1 `skip`), pesan saved di stderr.
- `zhi --fix doctor --health` (flag di depan subcommand) → exit 2 (USAGE).
- `zhi --health doctor` (flag di depan subcommand) → exit 2 (USAGE),
  konsisten pola `doctor` & `init`.
- Tidak ada file lain yang dibuat/diubah oleh `zhi doctor --health` (selain
  `.zhi/log.json` via mekanisme global log, dan `.output/health.{txt,json}`
  bila `--save`).
- `tsc --noEmit` + `npm run build` (postbuild-check) tetap hijau.

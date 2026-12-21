# Proposal: `zhi scan:file` — File Scanner

> Status: **PROPOSAL** — belum diimplementasikan.
> Dibuat: 2026-12-21.

## 1. Ringkasan

`zhi scan:file` memindai file-file yang sesuai pola di dalam project berjalan
dan menampilkan hasil pemindaian. Default extension yang dipindai adalah
`ts` dan `tsx`. Hasil dapat ditampilkan sebagai teks (default) atau JSON
(`--print`), sesuai konvensi output dua moda `zhi-cli`.

## 2. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Nama command | `scan:file` (nama command tunggal, bukan subcommand bertingkat) |
| 2 | Default extension | `.ts`, `.tsx` |
| 3 | Extension lain | Override via flag `--ext` (repeatable: `--ext js --ext jsx`) |
| 4 | Root scan | CWD secara default; `--root <path>` untuk override |
| 5 | Output default | Teks: daftar path relatif, satu per baris |
| 6 | Output JSON | `--print`: array string (path relatif) |
| 7 | Batas hasil | `--limit <n>` (default tak terbatas); entri terlama? tidak — hanya membatasi total, bukan window temporal |
| 8 | Sort | alfabetis (path relatif, case-sensitive) |
| 9 | Follow symlink | Tidak (hindari siklus & keluar dari project) |
| 10 | Exit code | `0` sukses (termasuk 0 hasil), `2` USAGE (argumen salah), `3` ENV_GUARD (root tidak ada / bukan directory) |

## 3. Interface CLI

```
zhi scan:file [options]

Options:
  --ext <ext>       Tambah extension untuk dipindai (tanpa titik, repeatable).
                    Default: ts, tsx. Flag ini MENIMPA default bila diberikan
                    minimal satu kali.
  --root <path>   Root directory untuk scan. Default: CWD.
  --limit <n>     Batasi total hasil yang ditampilkan (bilangan bulat ≥ 1).
  --print         Output JSON array ke stdout (tanpa teks).
  --include <glob>  (v2, belum diimplementasikan) — filter tambahan berbasis glob.
```

### Contoh

```
$ zhi scan:file
src/cli/index.ts
src/cli/commands/log.ts
src/constants/exit-codes.ts
...

$ zhi scan:file --ext js --ext jsx --ext json
package.json
...

$ zhi scan:file --print
["src/cli/index.ts", "src/cli/commands/log.ts", ...]

$ zhi scan:file --limit 3
src/cli/index.ts
src/cli/commands/log.ts
src/constants/exit-codes.ts
```

## 4. Perilaku & Aturan

1. **Deterministic** — hasil selalu terurut alfabetis path relatif, sehingga
   output dapat di-diff antar-runnning.
2. **Relatif terhadap root** — semua path yang ditampilkan relatif terhadap
   `--root` (atau CWD), diawali `./` **tidak** — langsung `src/...`,
   `dist/...`, dsb. (tanpa prefix `./`).
3. **Filter berdasarkan `src/constants/gitignore-entries.ts`** — daftar
   folder/file yang dilewati di-ambil dari konstanta yang sudah ada,
   bukan hard-coded ulang:
   ```ts
   import { GITIGNORE_MANDATORY, GITIGNORE_RECOMMENDED } from
     "../../constants/gitignore-entries.js";
   ```
   Pola yang dipakai = union `GITIGNORE_MANDATORY` + `GITIGNORE_RECOMMENDED`
   (semua `pattern` yang diakhiri `/` atau `*`). Konsekuensi: kalau nanti
   ada entri baru di `gitignore-entries.ts`, `scan:file` otomatis
   menghormatinya tanpa perlu diubah — satu sumber kebenaran.
   - Saat ini berarti: `node_modules/`, `dist/`, `.output/`, `.zhi/`,
     `.env`, `.env.*`, `*.log` otomatis di-exclude.
   - `.git/` **tidak** ada di `gitignore-entries.ts` (git menangani
     sendiri, tidak perlu di-gitignore oleh project) — tetap
     di-exclude secara eksplisit di `scan.ts` sebagai satu-satunya
     pengecualian, dengan komentar kenapa.
4. **Extension matching** — case-sensitive terhadap nama file, tidak
   case-sensitive terhadap extension (`.TS` dianggap sama dengan `.ts`
   agar aman di Windows/NTFS).
5. **File, bukan directory** — hanya entry yang `fs.statSync().isFile()`
   benar. Symlink ke file diikutkan; symlink ke directory tidak
   di-follow (lihat #9).
6. **0 hasil = exit 0**, dengan pesan ke stderr: `[zhi scan:file] (no files matched)`.
   Ini penting: "tidak ada file" bukan kegagalan.
7. **Root tidak valid** (tidak ada / bukan directory) → exit `3`
   (`ENV_GUARD`), pesan ke stderr.
8. **`--ext` dengan nilai kosong atau mengandung `/`** → exit `2`
   (`USAGE`), karena itu bukan extension valid.
9. **Tidak membaca isi file** — hanya nama & stat. Tidak ada parsing AST
   di v1 (biar ringan & cepat; parsing AST adalah fitur v2, lihat §7).

## 5. Struktur Implementasi

| File | Isi |
|---|---|
| `src/types/scan.ts` | `interface ScanOptions { ext, root, limit, print }`; `type ScanResult = readonly string[]` |
| `src/constants/scan.ts` | `DEFAULT_SCAN_EXTS = ["ts", "tsx"]`; `SCAN_ALWAYS_IGNORED = new Set([".git"])` — satu-satunya pengecualian di luar `gitignore-entries.ts` (git menangani sendiri, tidak perlu di-gitignore oleh project) |
| `src/functions/scan.ts` | `scanFiles(options): Promise<string[]>` — DFS iteratif (bukan rekursif, hindari stack overflow di tree dalam), filter extension + pola dari `gitignore-entries.ts` + `SCAN_ALWAYS_IGNORED`, sort, limit. Membangun `Set<string>` pola dari `GITIGNORE_MANDATORY` + `GITIGNORE_RECOMMENDED` + `SCAN_ALWAYS_IGNORED` sekali saat modul dimuat (bukan per-panggilan), lalu matching per-segment path (pola berakhir `/` = cocok di level directory mana pun di bawah root; pola `*` = glob sederhana) |
| `src/cli/commands/scan-file.ts` | Handler: parse arg khusus `scan:file` (`--ext` repeatable, `--root`, `--limit`, `--print`), panggil `scanFiles`, output teks/JSON, kembalikan `ExitCode` |
| `src/cli/index.ts` | Dispatch `scan:file` (dicatat sebagai satu string, bukan dua arg) |

### Parsing `--ext` repeatable
Beda dari `parse-flags.ts` global (yang tidak mendukung nilai +
repeatable), handler `scan:file` menulis parser sendiri untuk argumen
subcommand — konsisten dengan pola yang sudah dibangun di
`docs/id/commands/log.md` (setiap subcommand mem-parse argumennya sendiri,
flag global tetap diverifikasi terpisah di `index.ts`).

## 6. Keterbatasan v1

- Filter pakai **konstanta** `GITIGNORE_MANDATORY`/`GITIGNORE_RECOMMENDED`
  (bukan parser `.gitignore` sesungguhnya) — jadi file yang di-gitignore
  secara lokal (via `.git/info/exclude` atau gitignore tambahan di luar
  `gitignore-entries.ts`) tidak ikut terfilter. Ini trade-off: sederhana,
  deterministik, dan selalu selaras dengan daftar wajib di repo.
- Tidak ada paralelisasi I/O — DFS sequensial cukup untuk project skala
  developer (ribuan file, bukan jutaan).
- `--include` glob ditunda ke v2 (butuh library glob atau implementasi
  sendiri; di luar scope v1 untuk menjaga "zero deps baru").
- Tidak ada progress indicator — scan cukup cepat sehingga tidak perlu.

## 7. Arah v2 (catatan, bukan komitmen)

- `--include <glob>` / `--exclude <glob>` (filter berbasis pattern,
  kompatibel `**/`).
- Opsi `--ast` untuk memindai isi file (mis. ekstrak export/import,
  pakai `typescript` API yang sudah ada di devDependencies).
- Integrasi dengan `zhi vcs`: `zhi vcs` bisa memakai `scanFiles()` untuk
  mengetahui file mana yang perlu di-classify.

## 8. Definition of Done

- `zhi scan:file` (tanpa arg) menampilkan file `.ts`/`.tsx` di project,
  terurut alfabetis, path relatif, exit 0.
- `zhi scan:file --ext js` (tanpa ts/tsx) hanya menampilkan `.js`.
- `zhi scan:file --print` menghasilkan JSON array valid (diverifikasi
  dengan `JSON.parse`).
- `zhi scan:file --limit N` menghasilkan ≤ N baris.
- Semua pola di `GITIGNORE_MANDATORY` + `GITIGNORE_RECOMMENDED`
  (`node_modules/`, `dist/`, `.output/`, `.zhi/`, `.env`, `.env.*`,
  `*.log`) serta `.git/` tidak pernah muncul di hasil — diverifikasi
  dengan membuat file uji sementara di tiap folder tersebut.
- `zhi scan:file --root /nonexistent` → exit 3.
- `zhi scan:file --ext ""` atau `--ext a/b` → exit 2.
- `tsc --noEmit` + `npm run build` (postbuild-check) tetap hijau.

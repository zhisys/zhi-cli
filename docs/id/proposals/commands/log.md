# Proposal: `zhi log` — Command History

> Status: **PROPOSAL** — belum diimplementasikan.
> Dibuat: 2026-12-21.

## 1. Ringkasan

`zhi log` adalah subcommand yang menampilkan riwayat perintah `zhi` yang pernah
dipanggil oleh user di project berjalan. Riwayat disimpan **per-project** di
`.zhi/log.json` di dalam root repo, bersifat **privat** (gitignored), dan
dibatasi maksimal **500 entri**.

## 2. Keputusan Desain (Sudah Disepakati)

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Scope riwayat | **Per-project** — setiap repo punya riwayatnya sendiri |
| 2 | Kapan tercatat | **Setiap kali** user menjalankan command `zhi <…>` (termasuk `zhi log` sendiri) |
| 3 | Boleh di-commit? | **Tidak** — bersifat privat; wajib masuk `.gitignore` |
| 4 | Batas entri | **Default 500**, entri terlama dibuang lebih dulu (FIFO) |
| 5 | Bentuk data | **JSON array** (struktur terdefinisi, mudah di-parse) |
| 6 | Format output `zhi log` | Teks (default) atau JSON (`--print`) |

## 3. Lokasi & Format File

- Path: `<repoRoot>/.zhi/log.json`
  - Root project dideteksi dari CWD dengan mencari `.git/` (atau `package.json`
    sebagai fallback bila `.git/` tidak ada).
  - Folder `.zhi/` dibuat otomatis (bait) bila belum ada; `log.json` dibuat
    kosong `[]` bila belum ada.
- `.gitignore` (root repo): tambah baris
  ```
  .zhi/
  ```
  Folder `.zhi/` **seluruhnya** diabaikan (bukan hanya `log.json`), agar ruang
  berkembang bila nanti ada state lain (cache, dsb.) tanpa edit ulang
  gitignore.

### Struktur entri

```json
[
  {
    "cmd": "vcs commit",
    "args": ["--dry-run"],
    "ts": "2026-12-21T08:15:00.000Z",
    "exit": 0
  },
  {
    "cmd": "log",
    "args": ["--limit", "50"],
    "ts": "2026-12-21T08:15:10.000Z",
    "exit": 0
  }
]
```

| Field | Tipe | Keterangan |
|---|---|---|
| `cmd` | `string` | Subcommand yang dipanggil (mis. `vcs`, `build`, `log`, atau `""` bila langsung flag) |
| `args` | `readonly string[]` | Flag/posisi setelah subcommand, **tanpa** `zhi` itu sendiri |
| `ts` | `string` (ISO 8601) | Timestamp UTC saat command selesai dieksekusi |
| `exit` | `0 \| 1 \| 2 \| 3` | Exit code result (`OK`/`FAIL`/`USAGE`/`ENV_GUARD`) |

Entri disimpan berurutan **terlama → terbaru**; penulisan dilakukan dengan
append + trim, bukan rewrite penuh, agar aman bila dua sesi paralel menulis
serentak (lihat §7).

## 4. Perilaku `zhi log`

| Perintah | Fungsi |
|---|---|
| `zhi log` | Tampilkan **50** entri terakhir (default `--limit`) |
| `zhi log <n>` / `zhi log --limit <n>` | Tampilkan `n` entri terakhir |
| `zhi log --print` | Output JSON ke stdout (untuk agen); tanpa teks manusia |
| `zhi log clear` | Hapus seluruh riwayat (ganti isi jadi `[]`) — konfirmasi bila tanpa `--force` |
| `zhi log --since <iso>` | Hanya tampilkan entri sejak timestamp tertentu |

Format teks (default):
```
$ zhi log --limit 5
 2026-12-21 08:15:00  exit=0   zhi vcs commit --dry-run
 2026-12-21 08:15:10  exit=0   zhi log --limit 50
 2026-12-21 08:16:00  exit=2   zhi build --bogus
```

## 5. Perilaku Penulisan (di Setiap Panggilan `zhi`)

1. Jalankan command seperti biasa; dapatkan exit code.
2. Setelah selesai (sebelum set `process.exitCode`), panggil `appendLog(entry)`:
   - Baca `log.json` bila ada; bila tidak, mulai dari `[]`.
   - Append entri baru di akhir array.
   - Bila panjang > 500, buang dari depan hingga persis 500.
   - Tulis ulang file secara atomik: tulis ke `log.json.tmp` di folder yang
     sama, lalu `rename` ke `log.json` (rename di NTFS/ext4 adalah operasi
     atomik) → tidak ada kondisi setengah-tulis.
3. Kesalahan saat tulis log **tidak** mengubah exit code command utama —
   log bersifat *best-effort*; gagal log hanya dicatat ke stderr, command
   tetap mengembalikan exit code aslinya.

## 6. Implementasi (Struktur File)

| File | Isi |
|---|---|
| `src/functions/shared/ensure-zhi-dir.ts` | Deteksi root project + buat `.zhi/` bila perlu (pure-ish: I/O terbatas fs) — sebelumnya `src/functions/core/ensure-zhi-dir.ts` |
| `src/functions/commands/log.ts` | `appendLog(entry)`, `readLog(limit?, since?)`, `clearLog()` — satu-satunya tempat menulis/membaca `.zhi/log.json` |
| `src/types/commands/log.ts` | `interface LogEntry { cmd, args, ts, exit }` |
| `src/cli/index.ts` | Panggil `appendLog` setelah `main()` selesai; dispatch `log` ke handler baru |
| `src/functions/commands/log.ts` | Handler subcommand `zhi log` (tampil/clear/since) (sejak Fix #19 handler di `functions/`, bukan `cli/`) |
| `.gitignore` | Tambah `.zhi/` |
| `AGENTS.md` | Tambah entri tentang `.zhi/` + aturan "log bersifat privat, jangan commit" |

## 7. Keterbatasan & Catatan

- **Dua sesi paralel di project yang sama**: penulisan atomik (tmp+rename)
  mengurangi risiko korup, tapi dua proses yang baca-tulis hampir bersamaan
  tetap bisa saling menimpa append satu sama lain (last-writer-wins pada
  window kecil). Untuk scope tool developer ini dianggap acceptable; bila
  nanti `zhi vcs` (yang sudah dibahas di `docs/id/vcs.md`) butuh koordinasi
  lebih ketat, baru pertimbakan lock file.
- `.zhi/` **bukan** bagian dari `templates/` (aturan AGENTS.md: template =
  copy-only plain data di root, tidak dieksekusi) — `.zhi/` adalah *runtime
  state*, bukan template, jadi tidak melanggar aturan tersebut.
- Tidak ada enkripsi saat ini; "privat" di sini berarti *tidak ikut
  di-commit*, bukan *rahasia dari OS user lain di mesin yang sama*.

## 8. Definition of Done

- `zhi <any-command>` otomatis menambah 1 entri ke `.zhi/log.json` setelah
  selesai, dengan batas 500 entri.
- `zhi log` menampilkan 50 entri terakhir dalam format teks;
  `zhi log --print` menampilkan JSON.
- `zhi log clear --force` mengosongkan riwayat tanpa konfirmasi.
- `.zhi/` masuk `.gitignore`; `git status` di repo zhi-cli tidak pernah
  menampilkan file di bawah `.zhi/`.
- Gagal tulis log tidak memengaruhi exit code command utama.
- `tsc --noEmit` + `npm run build` (postbuild-check) tetap hijau.

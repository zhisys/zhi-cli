# Proposal: `--text` — Prompt Wajib untuk `zhi-ai chat`

> Status: **TERIMPLEMENTASI** (2026-12-25, `src/ai/functions/commands/chat.ts`).
> Domain: `zhi-ai` (`src/ai/*`, `@zhisystem/zhi-ai`) — CLI terpisah, **bukan**
> flag global `zhi-cli`.
> Flag: `--text <string>` — **value flag**, **wajib** untuk `zhi-ai chat`.
> Terkait: `docs/id/ai/proposals/commands/chat.md` (satu-satunya pemakai
> `--text` di v1).

## 1. Konteks & Masalah

`zhi-ai chat` butuh satu input: prompt yang akan dikirim ke AI. Prompt itu
berupa teks bebas (kalimat, pertanyaan, instruksi) yang panjangnya tak
terbatas dan bisa berisi spasi. Flag boolean tidak cocok — ia tidak membawa
nilai.

`--text <string>` adalah flag value yang membawa prompt tersebut, dan karena
`zhi-ai chat` tidak punya sumber input lain di v1 (tidak membaca stdin,
tidak ada argumen posisi), `--text` menjadi **wajib**: tanpa prompt, command
tidak bisa dijalankan.

## 2. Ringkasan

```
zhi-ai chat --text "<prompt>"
```

- **Tipe**: value flag (string).
- **Default**: tidak ada — `--text` wajib untuk `zhi-ai chat`.
- **Form yang diterima**:
  - `--text "halo"` (dua token)
  - `--text=halo` (satu token, `=`-separated)
- **Nilai kosong ditolak**: `--text ""` atau `--text=` → `USAGE` (2).
- **Tanpa `--text`** pada `zhi-ai chat` → `USAGE` (2) + pesan usage.
- **Diparsing oleh** `resolverFlags()` (`src/cli/functions/shared/resolvers.ts`)
  melalui `VALUE_FLAGS` — flag membaca `parsed.values.text`.

## 3. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Apakah `--text` boolean atau value flag? | **Value flag** — prompt adalah string bebas; boolean tak bisa membawa isi. |
| 2 | Default bila `--text` tanpa nilai? | **Tidak ada default** (berbeda dengan `--folder` yang default `src`) — `--text` tanpa nilai berarti `undefined` → `USAGE` (2). |
| 3 | Apakah `--text` wajib? | **Ya, untuk `zhi-ai chat`** — tanpa `--text` → `USAGE` (2). Command lain tidak memakainya. |
| 4 | Nilai eksplisit kosong (`--text ""` / `--text=`)? | **Ditolak** → `USAGE` (2). Prompt kosong bukan input yang berguna; lebih baik gagal cepat daripada mengirim pesan kosong ke LLM. |
| 5 | Form yang diterima? | Dua-duanya: `--text <value>` dan `--text=<value>` — perilaku bawaan `resolverFlags` (kedua form didukung untuk semua value flag). |
| 6 | Apakah `--text` global? | **Tidak** — per-command, hanya `zhi-ai chat` (v1). Flag hanya bermakna untuk command yang mengirim prompt. |
| 7 | Apakah `--text` membaca stdin? | **Tidak di v1** — prompt hanya lewat nilai flag. Prompt panjang / file → arah v2 (`--file`). |
| 8 | Apakah `--text` memengaruhi exit code? | **Ya, hanya validasi argumen**: absen/kosong → `USAGE` (2). Di luar itu tidak mengubah exit code. |
| 9 | Apakah nilainya boleh mengandung secret? | Nilai prompt adalah input user — tidak dicetak ulang ke log/output oleh kode zhi. Kode tidak pernah menambahkan/mencetak `AI_API_KEY`. |
| 10 | Berapa banyak `--text` bisa diberikan? | **Satu** — kejadian terakhir menang (perilaku `resolverFlags`: `values.text = val`). Prompt panjang ditulis sebagai satu string. |

## 4. Kenapa Value Flag, Bukan Boolean

| Aspek | Boolean (mis. `--print`) | Value flag (`--text`) |
|---|---|---|
| Membawa isi? | Tidak — hanya `true`/`false` | Ya — string prompt |
| Dipakai untuk | Toggle perilaku | Data input |
| Default | `false` | Tidak ada (wajib untuk `chat`) |
| Contoh | `zhi-ai test --json` | `zhi-ai chat --text "halo"` |

`resolverFlags` membedakan keduanya lewat daftar `VALUE_FLAGS`:
flag yang ada di `VALUE_FLAGS` mengonsumsi token berikutnya sebagai nilai;
flag yang hanya ada di `IMPLEMENTED_FLAGS` diperlakukan boolean. Karena itu
`text` **wajib** masuk ke `VALUE_FLAGS` saat implementasi.

## 5. Perilaku Rinci

### 5.1 Validasi (di parser `chat`)

Setelah `resolverFlags(argv)`:

```ts
const parsed = resolverFlags(argv);
// `parsed.values.text` = undefined bila --text tidak diberikan,
// atau flag diberikan tanpa nilai (mis. `zhi-ai chat --text --json`).
if (parsed.values.text === undefined || parsed.values.text === "") {
  console.error(
    '[zhi-ai chat] --text is required.\n' +
    '  Usage: zhi-ai chat --text "<prompt>"',
  );
  return ExitCode.USAGE;
}
```

Kasus yang tertangani oleh `resolverFlags`:

| Input | Hasil `parsed.values.text` | Exit |
|---|---|---|
| `--text "halo"` | `"halo"` | lanjut |
| `--text=halo` | `"halo"` | lanjut |
| `--text ""` | `undefined` + token masuk `unknown` | 2 (`USAGE`) |
| `--text=` | `undefined` + token masuk `unknown` | 2 (`USAGE`) |
| `--text` (tanpa nilai) | `undefined` | 2 (`USAGE`) |
| `--text --json` | `--json` dianggap flag berikutnya → `undefined` | 2 (`USAGE`) |
| abaikan `--text` | `undefined` | 2 (`USAGE`) |

> Catatan perilaku `resolverFlags` saat ini: value flag dengan token
> berikutnya yang diawali `-` dianggap tanpa nilai dan jatuh ke
> `VALUE_FLAG_DEFAULTS[flag]`. Untuk `text`, default-nya `undefined`, jadi
> hasilnya `undefined` → `USAGE`. Tidak perlu logika parser tambahan.

### 5.2 Pesan error

```
$ zhi-ai chat
[zhi-ai chat] --text is required.
  Usage: zhi-ai chat --text "<prompt>"
```

```
$ zhi-ai chat --text ""
[zhi-ai chat] Unknown option(s): --text
  Usage: zhi-ai chat --text "<prompt>"
```

`--text ""` dan `--text=` masuk ke `parsed.unknown` (bukan nilai kosong) —
parser `chat` memeriksa `unknown` lebih dulu seperti handler lain
(`Unknown option(s): ...`), lalu memetakannya ke `USAGE` (2). Jadi kedua
kasus kosong tetap berakhir di exit 2 tanpa parser tambahan.

### 5.3 Contoh penggunaan

```
# dua token:
$ zhi-ai chat --text "Apa itu ESM di Node.js?"

# satu token dengan '=':
$ zhi-ai chat --text="Apa itu ESM di Node.js?"
```

## 6. Dampak terhadap Kode yang Sudah Ada

Registry saat ini **belum lengkap** untuk `--text`: `"text"` sudah ada di
`IMPLEMENTED_FLAGS` (kedua domain) dan `AI_IMPLEMENTED_FLAGS`, tetapi belum
di `VALUE_FLAGS` — sehingga `resolverFlags` saat ini akan memperlakukannya
sebagai boolean. Saat implementasi, lengkapi:

| File | Aksi |
|---|---|
| `src/cli/constants/shared/flags.ts` | Tambah `"text"` ke `VALUE_FLAGS` (saat ini baru di `IMPLEMENTED_FLAGS`). |
| `src/ai/constants/shared/flags.ts` | Tambah `"text"` ke `AI_VALUE_FLAGS`; `AiValueFlag`/`AiFlagBaseName` ikut menyesuaikan. |
| `src/cli/functions/shared/resolvers.ts` | Tambah `text: undefined` ke `VALUE_FLAG_DEFAULTS` dan init `values` (keduanya typed `[K in ValueFlag]` sehingga wajib). |
| `src/ai/functions/commands/chat.ts` | `parseAiChatArgs`: baca `parsed.values.text`; absen/kosong → `USAGE` (2). |
| `src/ai/constants/shared/command-flag-matrix.ts` | Entry `chat`: flag `text` dengan `description`; jadikan satu-satunya flag, hapus placeholder `print`/`json`/`save`. (Matrix tidak punya penanda "required" — kewajiban `--text` ditegakkan di handler `chat`.) |
| `src/ai/types/commands/chat.ts` | Bila memakai tipe parser: `AiChatFlags.text: string \| undefined`. |

**Tidak berubah:** flag `--text` tidak ditambahkan ke `AI_COMMAND_FLAG_MATRIX`
command lain, dan tidak memengaruhi `zhi-ai init`/`zhi-ai test` — keduanya
tetap menolak `--text` sebagai unknown → `USAGE` (2).

## 7. Definition of Done

| # | Kriteria | Verifikasi |
|---|---|---|
| 1 | `zhi-ai chat --text "halo"` menerima `"halo"` sebagai prompt | `parseAiChatArgs([" --text","halo"]).text === "halo"` |
| 2 | `zhi-ai chat --text=halo` menerima `"halo"` | sama |
| 3 | `zhi-ai chat` tanpa `--text` → exit 2 (`USAGE`) + pesan | exit 2 |
| 4 | `zhi-ai chat --text ""` → exit 2 (`USAGE`) | exit 2 |
| 5 | `zhi-ai chat --text=` → exit 2 (`USAGE`) | exit 2 |
| 6 | `zhi-ai chat --text` (tanpa nilai) → exit 2 (`USAGE`) | exit 2 |
| 7 | `zhi-ai chat --text "halo" --foo` → exit 2 (`USAGE`, flag tak dikenal) | exit 2 |
| 8 | `text` ada di `VALUE_FLAGS` dan `AI_VALUE_FLAGS` | `resolverFlags(["--text","halo"]).values.text === "halo"` |
| 9 | `--text` tidak mengubah exit code di luar validasi argumen | chat sukses tetap 0; call LLM error tetap 1 |
| 10 | Nilai prompt tidak pernah memunculkan `AI_API_KEY` ke output/log | grep key di output → kosong |
| 11 | `tsc --noEmit` + `npm run build` hijau | build output |

## 8. Keterbatasan v1

- **Hanya satu prompt per pemanggilan** — bukan multi-turn.
- **Tidak membaca stdin / file** — prompt harus lewat `--text`.
- **Tidak ada flag kustomisasi** — hanya `--text` (tidak ada `--model`,
  `--temperature`, `--max-tokens`).
- **Tidak global** — hanya `zhi-ai chat`.
- **Prompt sebagai argumen shell** — panjang prompt dibatasi shell / OS
  untuk argumen command.

## 9. Arah v2

- **`--file <path>`** — baca prompt dari file (untuk prompt panjang).
- **stdin** — `zhi-ai chat --text -` membaca prompt dari stdin.
- **Multi-turn** — `--text` dapat diulang atau sesi interaktif.
- **Flag kustomisasi** — `--model`, `--temperature`, `--max-tokens`.
- **Flag global** — bila command lain mulai butuh prompt (mis.
  `zhi-ai summarize --text ...`).

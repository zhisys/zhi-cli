# Proposal: `zhi-ai chat` — Chat Bot Dasar dengan AI yang Sudah Di-init

> Status: **TERIMPLEMENTASI** (2026-12-25, `src/ai/functions/commands/chat.ts`).
> Domain: `zhi-ai` (`src/ai/*`, `@zhisystem/zhi-ai`) — CLI terpisah, **bukan**
> subcommand `zhi-cli ai`.
> Bentuk CLI: `zhi-ai chat --text "<prompt>"` — 1 argumen posisi (`chat`),
> tanpa subcommand nested.
> Terkait: `docs/id/ai/proposals/commands/init.md` (penyiapan config & state),
> `docs/id/ai/proposals/commands/test.md` (`llm-echo` — pola call `openai` yang
> sama), `docs/id/ai/proposals/flags/text.md` (flag wajib `--text`).

## 1. Konteks & Masalah

`zhi-ai init` menyiapkan repo untuk AI: `.zhi.json` blok `ai.{baseUrl,model}`,
`AI_API_KEY` di `.env`, state `.zhi/ai.json`, dan snapshot
`.output/ai-context.json`. `zhi-ai test` memvalidasi lingkungan itu, termasuk
satu call LLM `llm-echo`.

Setelah lingkungan AI siap, user belum punya cara cepat untuk **mengobrol
dengan AI memakai konfigurasi yang sudah di-init** — tanpa membuka tool lain,
tanpa menyalin ulang `baseUrl`/`model`/`apiKey` ke command manual. `zhi-ai chat`
mengisi celah itu: satu prompt masuk → satu jawaban assistant keluar, memakai
`ai.baseUrl` + `ai.model` dari `.zhi.json` dan `AI_API_KEY` dari `.env`.

## 2. Ringkasan

`zhi-ai chat --text "<prompt>"` adalah **chat bot dasar satu-shot**:

1. Validasi argumen: `--text` **wajib** (lihat `flags/text.md`).
2. Cek prekondisi: project root, AI sudah di-init, config + key tersedia.
3. Kirim satu pesan `role: "user"` ke endpoint OpenAI-compatible via `openai`.
4. Cetak satu respons assistant ke stdout, selesai.

Bukan REPL, bukan streaming, bukan multi-turn di v1 — tidak ada sesi yang
disimpan dan tidak ada riwayat percakapan.

## 3. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Bentuk CLI? | `zhi-ai chat --text "<prompt>"` — 1 argumen posisi (`chat`), tanpa subcommand nested. Konsisten dengan `zhi-ai <init\|test\|chat> [flags]`. |
| 2 | Apakah `--text` wajib? | **Ya** — tanpa `--text` / nilai kosong (`--text ""` atau `--text=`) → `USAGE` (2). Detail: `flags/text.md`. |
| 3 | Mode interaksi? | **Satu-shot** — satu prompt, satu respons, exit. Bukan REPL / streaming / multi-turn di v1. |
| 4 | Memakai konfigurasi apa? | Yang di-init: `ai.baseUrl` + `ai.model` dari `.zhi.json`, `AI_API_KEY` dari `.env` (via `dotenv`). Sama persis dengan `zhi-ai test` (`llm-echo`). |
| 5 | Apakah memanggil LLM? | **Ya** — satu call `chat.completions.create` via package `openai`. Ini *tujuan* command (beda dengan `init` yang deterministik). |
| 6 | Apakah AI harus sudah di-init? | **Ya** — cek `.zhi/ai.json` (marker state init) + `ai.{baseUrl,model}` di `.zhi.json` + `AI_API_KEY` di `.env`. Belum siap → `ENV_GUARD` (3) dengan arahan `zhi-ai init`. |
| 7 | Apakah menyuntikkan `.output/ai-context.json` ke prompt? | **Tidak di v1** — basic chat saja (`messages: [{ role: "user", content: text }]`). Context injection / prompt sistem adalah arah v2. |
| 8 | Flag selain `--text`? | **Tidak ada di v1** — hanya `--text`. `--print`/`--json`/`--save` yang masih placeholder di matrix `chat` **tidak dipakai** dan dibersihkan saat implementasi. |
| 9 | Bentuk output? | Respons assistant mentah ke stdout (`choices[0].message.content`), satu blok teks. Error API / respons kosong → stderr, exit `FAIL` (1). |
| 10 | Exit code? | `0` sukses · `1` call LLM gagal / respons kosong · `2` argumen salah (`--text` absent/empty/unknown) · `3` env belum siap (no project root, AI belum di-init, config/key hilang). |
| 11 | Mengubah state? | **Tidak** — read-only terhadap project. Tidak menulis `.zhi/ai.json`, `.output/*`, atau riwayat chat. |
| 12 | Tercatat di log? | **Ya** — auto-append `.zhi/log.json` (mekanisme global `zhi-cli`). Nilai `AI_API_KEY` tidak pernah dicetak/di-log. |
| 13 | Dependensi baru? | **Tidak** — memakai `openai` + `dotenv` yang sudah ada (`init.md` §6, `test.md` §2). |

## 4. Alur Eksekusi

```
zhi-ai chat --text "<prompt>"
        │
        ├─ parse argumen (parseAiChatArgs)
        │    ├─ unknown flag / posisi ekstra  → USAGE (2)
        │    └─ --text absen atau kosong      → USAGE (2)
        │
        ├─ findProjectRoot(cwd)
        │    └─ tidak ditemukan               → ENV_GUARD (3)
        │
        ├─ load .env (dotenv, quiet)
        │    └─ AI_API_KEY absen/kosong        → ENV_GUARD (3)
        │
        ├─ baca .zhi.json → ai.{baseUrl,model}
        │    └─ blok/field kosong              → ENV_GUARD (3)
        │
        ├─ cek marker init .zhi/ai.json
        │    └─ tidak ada                      → ENV_GUARD (3)
        │         arahan: jalankan `zhi-ai init`
        │
        ├─ new OpenAI({ baseURL: ai.baseUrl, apiKey, timeout, maxRetries: 0 })
        │    └─ chat.completions.create({
        │         model: ai.model,
        │         messages: [{ role: "user", content: text }],
        │       })
        │
        ├─ content === choices[0]?.message?.content ?? ""
        │    ├─ kosong                         → FAIL (1)
        │    └─ error API                      → FAIL (1)
        │
        └─ cetak content ke stdout             → OK (0)
```

**Prekondisi "AI sudah di-init"** dicek berlapis agar pesannya jelas:

| Kondisi | Pesan (stderr) | Exit |
|---|---|---|
| No project root | `[zhi-ai] no project root found` | 3 |
| `.zhi/ai.json` tidak ada | `[zhi-ai chat] AI not initialized — run \`zhi-ai init\` first` | 3 |
| `AI_API_KEY` absen/kosong | `[zhi-ai chat] AI_API_KEY missing in .env — run \`zhi-ai init\`` | 3 |
| `ai.baseUrl`/`ai.model` kosong | `[zhi-ai chat] ai config missing in .zhi.json — run \`zhi-ai init\` first` | 3 |
| Call LLM error | `[zhi-ai chat] LLM request failed: <reason>` (tanpa key) | 1 |
| Respons kosong | `[zhi-ai chat] empty response from <model>` | 1 |

Urutan cek: project root → marker `.zhi/ai.json` → `.env`/`AI_API_KEY` →
`.zhi.json` `ai.{baseUrl,model}`. Semua kegagalan prekondisi memakai
`ENV_GUARD` (3) karena environment/config belum siap, selaras dengan
prekondisi `zhi-ai init` (§3 #8 `init.md`).

## 5. Bentuk Output

### 5.1 stdout (sukses)

Respons assistant apa adanya — **tanpa** header, prefix, atau label:

```
$ zhi-ai chat --text "Jelaskan apa itu ESM di Node.js dalam satu kalimat."
ESM (ECMAScript Modules) adalah format modul standar JavaScript dengan
import/export statis yang dipakai Node.js lewat "type": "module".
```

### 5.2 stderr (error)

```
$ zhi-ai chat --text "halo"
[zhi-ai chat] AI not initialized — run `zhi-ai init` first
```

### 5.3 Tipe (implementasi)

Tidak ada envelope JSON di v1 (tidak ada `--print`/`--json`). Bila nanti
output terstruktur dibutuhkan, tipe berikut dapat ditambahkan di
`src/ai/types/commands/chat.ts`:

```ts
export interface AiChatResult {
  readonly model: string;
  readonly prompt: string;
  readonly content: string;
}

export interface AiChatFlags {
  readonly text: string | undefined; // --text (wajib)
  readonly unknown: readonly string[];
}
```

## 6. Integrasi & Dependensi

- **Konfigurasi** — sama dengan `zhi-ai test` (`test.md` §4.2):
  - `.zhi.json` → `ai.baseUrl`, `ai.model` (metadata, committed).
  - `.env` → `AI_API_KEY` (rahasia, gitignored, dibaca via `dotenv`).
  - `.zhi/ai.json` → marker state yang ditulis `zhi-ai init`.
- **SDK** — `openai` (`new OpenAI({ baseURL: ai.baseUrl, apiKey, timeout, maxRetries: 0 })`),
  kompatibel dengan endpoint OpenAI-compatible apa pun via `baseURL`.
- **Tidak ada modul baru yang menduplikasi `src/cli/*`** — memakai
  `ExitCode`, `findProjectRoot`, `resolverFlags` dari `src/cli/*`.
- **Timeout & retry** — timeout wajar (mis. 30s, konstanta `chat` sendiri),
  `maxRetries: 0` agar kegagalan langsung terlihat dan tidak menggantung.
- **Keamanan** — `AI_API_KEY` tidak pernah muncul di stdout, stderr, pesan
  error, `.zhi/log.json`, atau `.output/*`; pesan error hanya menyertakan
  alasan singkat (mis. status HTTP) dari SDK.

## 7. Definition of Done

| # | Kriteria | Verifikasi |
|---|---|---|
| 1 | `zhi-ai chat --text "halo"` mengirim prompt ke `ai.model` dan mencetak respons assistant, exit 0 | stdout non-kosong = `choices[0].message.content` |
| 2 | Tanpa `--text` → exit 2 (`USAGE`) + pesan bahwa `--text` wajib | `zhi-ai chat` → exit 2 |
| 3 | `--text ""` / `--text=` → exit 2 (`USAGE`) | exit 2 |
| 4 | `--text "halo"` + flag tak dikenal (mis. `--foo`) → exit 2 (`USAGE`) | exit 2 |
| 5 | AI belum di-init (`.zhi/ai.json` tak ada) → exit 3 (`ENV_GUARD`), pesan mengarahkan ke `zhi-ai init` | exit 3 |
| 6 | `AI_API_KEY` tidak ada / kosong → exit 3 (`ENV_GUARD`) | exit 3 |
| 7 | `ai.baseUrl`/`ai.model` kosong/tak ada di `.zhi.json` → exit 3 (`ENV_GUARD`) | exit 3 |
| 8 | Error API atau respons kosong → stderr + exit 1 (`FAIL`); `AI_API_KEY` tidak pernah dicetak | exit 1, grep key di output → kosong |
| 9 | Tidak mengubah state project (tidak menulis `.zhi/ai.json`, `.output/*`, riwayat) | `git status` bersih setelah chat |
| 10 | Dependensi AI tetap hanya `openai` + `dotenv` | `zhi-ai test` check `no-llm-dep` pass |
| 11 | `tsc --noEmit` + `npm run build` hijau | build output |

## 8. Keterbatasan v1

- **Satu-shot** — tidak ada riwayat percakapan; tiap panggilan independen.
- **Tidak ada context repo** — `.output/ai-context.json` tidak disuntikkan;
  prompt dikirim apa adanya.
- **Tidak ada mode output terstruktur** — tidak ada `--print`/`--json`/`--save`.
- **Tidak ada override** — model/baseUrl selalu dari `.zhi.json`; tidak ada
  `--model`/`--provider`/`--base-url`.
- **Tidak membaca stdin** — prompt hanya lewat `--text`.
- **Tidak streaming** — respons dicetak setelah selesai.

## 9. Arah v2

- **Context injection** — sertakan ringkasan `.output/ai-context.json`
  (struktur/audit/health/git) sebagai system prompt atau pesan tambahan.
- **Multi-turn / REPL** — sesi interaktif dengan riwayat dalam memori.
- **Streaming** — cetak token bertahap (`stream: true`).
- **Override config** — `--model`, `--base-url`, `--temperature`, `--max-tokens`.
- **Output terstruktur** — `--print`/`--json`/`--save` (envelope `AiChatResult`).
- **Prompt dari stdin/file** — `--file <path>` untuk prompt panjang.

## 10. File & Modul (rencana implementasi)

Scaffold mengikuti struktur domain `zhi-ai` (`src/ai/*`) dan sudah tersedia
sebagai placeholder:

| File | Peran |
|---|---|
| `src/ai/functions/commands/chat.ts` | Handler `chatHandle(argv)` + `parseAiChatArgs(argv)`. |
| `src/ai/constants/commands/chat.ts` | Konstanta milik `chat` (mis. timeout). |
| `src/ai/types/commands/chat.ts` | `AiChatResult`, `AiChatFlags` (bila diperlukan). |
| `src/ai/constants/shared/commands.ts` | `AI_COMMAND_BASE_NAMES` + `AI_COMMAND_HANDLER_EXPORTS.chat`. |
| `src/ai/constants/shared/command-flag-matrix.ts` | Entry `chat`: `description` nyata, flag `text` (wajib). |
| `src/ai/constants/shared/flags.ts` | `text` di `AI_IMPLEMENTED_FLAGS` dan `AI_VALUE_FLAGS`. |
| `src/cli/constants/shared/flags.ts` | `text` di `IMPLEMENTED_FLAGS` **dan** `VALUE_FLAGS` (saat ini baru di `IMPLEMENTED_FLAGS`). |

> Catatan: pada matrix `chat` saat ini `text` belum tercantum dan
> `print/json/save` masih `<TODO>`. Saat implementasi, ganti entry `chat`
> dengan `text` sebagai satu-satunya flag (required), dan hapus `print`/`json`/`save`
> karena tidak termasuk v1.

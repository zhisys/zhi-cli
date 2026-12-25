import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

const CHAT_CLI = path.resolve("dist/ai/index.js");
const { chatComplete } = await import(
  pathToFileURL(path.resolve("dist/ai/functions/commands/chat.js")).href
);
const { chatRenderMarkdown } = await import(
  pathToFileURL(path.resolve("dist/ai/functions/commands/chat.js")).href
);
const {
  chatParseSlashCommand,
  chatIsAllowedTool,
  chatToolArgv,
  chatRunTool,
} = await import(
  pathToFileURL(path.resolve("dist/ai/functions/commands/chat.js")).href
);

const SSE_HEADERS = { "content-type": "text/event-stream" };
const SSE_BODY =
  'data: {"id":"mock","object":"chat.completion.chunk","created":0,"model":"mock-model","choices":[{"index":0,"delta":{"content":"po"},"finish_reason":null}]}\n\n' +
  'data: {"id":"mock","object":"chat.completion.chunk","created":0,"model":"mock-model","choices":[{"index":0,"delta":{"content":"ng"},"finish_reason":null}]}\n\n' +
  'data: {"id":"mock","object":"chat.completion.chunk","created":0,"model":"mock-model","choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\n' +
  "data: [DONE]\n\n";

async function startSlowServer(delayMs, status = 200) {
  let count = 0;
  const server = http.createServer((req, res) => {
    count += 1;
    req.resume();
    req.on("end", () => {
      setTimeout(() => {
        res.writeHead(status, status === 200 ? SSE_HEADERS : { "content-type": "application/json" });
        res.end(status === 200 ? SSE_BODY : JSON.stringify({ error: { message: "boom" } }));
      }, delayMs);
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return { server, port, getCount: () => count };
}

function startMockServer() {
  const requests = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      requests.push(JSON.parse(body));
      res.writeHead(200, SSE_HEADERS);
      res.end(SSE_BODY);
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve({ server, requests, port: address.port });
    });
  });
}

function runChat(cwd, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CHAT_CLI, "chat"], {
      cwd,
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout, stderr }));
    child.stdin.end(input);
  });
}

test("chat: loop percakapan menyimpan sesi UUID dan mengirim riwayat", async () => {
  const { server, requests, port } = await startMockServer();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zhi-chat-"));
  try {
    fs.writeFileSync(path.join(dir, "package.json"), '{"name":"tmp"}');
    fs.writeFileSync(
      path.join(dir, ".zhi.json"),
      JSON.stringify({
        ai: { baseUrl: `http://127.0.0.1:${port}/v1`, model: "mock-model" },
      }),
    );
    fs.writeFileSync(path.join(dir, ".env"), "AI_API_KEY=test-key\n");
    fs.mkdirSync(path.join(dir, ".zhi"), { recursive: true });
    fs.writeFileSync(path.join(dir, ".zhi", "ai.json"), "{}\n");

    const result = await runChat(dir, "halo\nlagi\n/quit\n");
    assert.equal(result.code, 0, result.stderr);
    assert.equal(requests.length, 2);
    assert.equal(requests[0].stream, true);
    assert.equal(requests[0].messages.length, 1);
    assert.equal(requests[1].messages.length, 3);
    assert.equal(requests[1].messages[1].content, "pong");
    assert.equal(result.stdout, "pong\npong\n");
    assert.doesNotMatch(result.stderr, /type exit or quit/);

    const sessionsDir = path.join(dir, ".zhi", "ai-chat-sessions");
    const files = fs.readdirSync(sessionsDir);
    assert.equal(files.length, 1);
    assert.match(files[0], /^[0-9a-f-]{36}\.json$/i);

    const session = JSON.parse(
      fs.readFileSync(path.join(sessionsDir, files[0]), "utf8"),
    );
    assert.equal(session.id, files[0].replace(/\.json$/, ""));
    assert.deepEqual(
      session.messages.map((m) => m.role),
      ["user", "assistant", "user", "assistant"],
    );
    assert.ok(session.messages.some((m) => m.content === "pong"));

    const rejected = spawnSync(
      process.execPath,
      [CHAT_CLI, "chat", "--text", "halo"],
      { cwd: dir, encoding: "utf8" },
    );
    assert.equal(rejected.status, 2);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("chat: timeout di-retry 3x, error non-timeout tidak di-retry", async () => {
  const { default: OpenAI } = await import("openai");

  const slow = await startSlowServer(120);
  try {
    const client = new OpenAI({
      baseURL: `http://127.0.0.1:${slow.port}/v1`,
      apiKey: "test-key",
      timeout: 20,
      maxRetries: 0,
    });
    await assert.rejects(() =>
      chatComplete(client, "mock-model", [
        { role: "user", content: "halo", ts: new Date().toISOString() },
      ]),
    );
    assert.equal(slow.getCount(), 4);
  } finally {
    slow.server.closeAllConnections();
    slow.server.close();
  }

  const failing = await startSlowServer(0, 500);
  try {
    const client = new OpenAI({
      baseURL: `http://127.0.0.1:${failing.port}/v1`,
      apiKey: "test-key",
      timeout: 500,
      maxRetries: 0,
    });
    await assert.rejects(() =>
      chatComplete(client, "mock-model", [
        { role: "user", content: "halo", ts: new Date().toISOString() },
      ]),
    );
    assert.equal(failing.getCount(), 1);
  } finally {
    failing.server.closeAllConnections();
    failing.server.close();
  }
});

test("chat: stream yang macet di tengah juga timeout dan di-retry 3x", async () => {
  const { default: OpenAI } = await import("openai");
  let count = 0;
  const server = http.createServer((req, res) => {
    count += 1;
    req.resume();
    req.on("end", () => {
      res.writeHead(200, SSE_HEADERS);
      res.write(
        'data: {"id":"mock","object":"chat.completion.chunk","created":0,"model":"mock-model","choices":[{"index":0,"delta":{"content":"po"},"finish_reason":null}]}\n\n',
      );
      // Never end the response: headers arrived, body stalls.
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  try {
    const client = new OpenAI({
      baseURL: `http://127.0.0.1:${port}/v1`,
      apiKey: "test-key",
      timeout: 20,
      maxRetries: 0,
    });
    await assert.rejects(() =>
      chatComplete(client, "mock-model", [
        { role: "user", content: "halo", ts: new Date().toISOString() },
      ]),
    );
    assert.equal(count, 4);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test("chat: render Markdown memakai dedent + ink-markdown", () => {
  const rendered = chatRenderMarkdown(
    "# Judul\n\nIni **tebal** dan `kode`.\n",
  );
  assert.match(rendered, /# Judul/);
  assert.match(rendered, /tebal/);
  assert.match(rendered, /kode/);
  assert.doesNotMatch(rendered, /\*\*/);
});

test("chat: slash command role & allowlist diparse benar", () => {
  assert.deepEqual(chatParseSlashCommand("/quit"), { kind: "quit" });
  assert.deepEqual(chatParseSlashCommand(" /QUIT "), { kind: "quit" });
  assert.deepEqual(chatParseSlashCommand("/system Kamu asisten"), {
    kind: "system",
    content: "Kamu asisten",
  });
  assert.deepEqual(chatParseSlashCommand("/developer formal"), {
    kind: "developer",
    content: "formal",
  });
  assert.deepEqual(chatParseSlashCommand("/tool call_1 {\"ok\":true}"), {
    kind: "tool",
    toolCallId: "call_1",
    content: '{"ok":true}',
  });
  assert.deepEqual(chatParseSlashCommand("/system"), { kind: "unknown" });
  assert.deepEqual(chatParseSlashCommand("/tool call_1"), { kind: "unknown" });
  assert.deepEqual(chatParseSlashCommand("halo /system"), {
    kind: "message",
    content: "halo /system",
  });

  assert.equal(chatIsAllowedTool("curl"), true);
  assert.equal(chatIsAllowedTool("node"), true);
  assert.equal(chatIsAllowedTool("rm"), false);
  assert.deepEqual(chatToolArgv('{"argv":["-s","https://example.com"]}'), [
    "-s",
    "https://example.com",
  ]);
  assert.equal(chatToolArgv('{"argv":"nope"}'), null);
  assert.equal(chatToolArgv("not json"), null);
});

test("chat: role command tersimpan dan tool call diproses di non-TTY", async () => {
  const requests = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      const parsed = JSON.parse(body);
      requests.push(parsed);
      res.writeHead(200, SSE_HEADERS);
      if (requests.length === 1) {
        res.write(
          'data: {"id":"mock","object":"chat.completion.chunk","created":0,"model":"mock-model","choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"id":"call_1","type":"function","function":{"name":"node","arguments":"{\\"argv\\":[\\"-e\\",\\"console.log(1+1)\\"]}"}}]},"finish_reason":null}]}\n\n',
        );
        res.end("data: [DONE]\n\n");
        return;
      }
      res.end(SSE_BODY);
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zhi-chat-"));
  try {
    fs.writeFileSync(path.join(dir, "package.json"), '{"name":"tmp"}');
    fs.writeFileSync(
      path.join(dir, ".zhi.json"),
      JSON.stringify({
        ai: { baseUrl: `http://127.0.0.1:${port}/v1`, model: "mock-model" },
      }),
    );
    fs.writeFileSync(path.join(dir, ".env"), "AI_API_KEY=test-key\n");
    fs.mkdirSync(path.join(dir, ".zhi"), { recursive: true });
    fs.writeFileSync(path.join(dir, ".zhi", "ai.json"), "{}\n");

    const result = await runChat(
      dir,
      "/system Kamu asisten\n/developer formal\n/quit\n",
    );
    assert.equal(result.code, 0, result.stderr);
    assert.equal(requests.length, 0);

    const sessionFile = path.join(
      dir,
      ".zhi",
      "ai-chat-sessions",
      fs.readdirSync(path.join(dir, ".zhi", "ai-chat-sessions"))[0],
    );
    const session = JSON.parse(fs.readFileSync(sessionFile, "utf8"));
    assert.deepEqual(
      session.messages.map((m) => m.role),
      ["system", "developer"],
    );

    // Tool call via non-TTY: model minta `node`, non-TTY menolak by default.
    const result2 = await runChat(dir, "hitung\n/quit\n");
    assert.equal(result2.code, 0, result2.stderr);
    assert.equal(requests.length, 2);
    assert.equal(requests[0].tools.length, 2);
    assert.equal(requests[0].tool_choice, "auto");
    const toolMessage = requests[1].messages.find((m) => m.role === "tool");
    assert.equal(toolMessage.tool_call_id, "call_1");
    assert.equal(toolMessage.content, "tool call denied");

    const allowed = await chatRunTool("curl", ["--version"]);
    assert.equal(typeof allowed.ok, "boolean");
    assert.equal(typeof allowed.output, "string");
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test("重启 CLI 后，模型收到完整的工具历史，旧消息不重复落盘", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "my-harness-session-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  // 只替换 HTTP 响应；CLI、工具执行、协议转换和文件读写均走真实代码。
  const mock = `globalThis.fetch = async (_, { body }) => {
    const { messages, stream } = JSON.parse(body);
    if (stream !== true) throw new Error("CLI 没有请求流式输出");
    const last = messages.at(-1);
    const deltas = last.content === "几点"
      ? [{tool_calls:[{index:0,id:"clock",function:{name:"now",arguments:"{"}}]},
         {tool_calls:[{index:0,function:{arguments:"}"}}]}]
      : last.role === "tool" ? [{content:"已查"},{content:"时间"}] : [{content:JSON.stringify(messages)}];
    const events = deltas.map(delta => "data: " + JSON.stringify({choices:[{delta}]}) + "\\n\\n");
    return new Response(events.join("") + "data: [DONE]\\n\\n");
  };`;
  const cli = fileURLToPath(new URL("../apps/cli/src/index.ts", import.meta.url));
  const run = (input, commands = "exit\n") => spawnSync(process.execPath, [
    "--import", import.meta.resolve("tsx"), "--import", `data:text/javascript,${encodeURIComponent(mock)}`, cli, input,
  ], { cwd, env: { ...process.env, OPENAI_MODEL: "mock", OPENAI_API_KEY: "mock" }, input: commands, encoding: "utf8" });
  const first = run("几点");
  assert.equal(first.status, 0, first.stderr);
  assert.equal(first.stdout.split(/\r?\n/)[0], "已查时间");
  const file = join(cwd, ".my-harness", "session.jsonl");
  const before = readFileSync(file, "utf8");
  assert.equal(before.trimEnd().split("\n").length, 4);
  // 查看本地状态只读取计数，不发请求，也不增加对话历史。
  const status = run("", "/status\nexit\n");
  assert.equal(status.status, 0, status.stderr);
  assert.match(status.stdout, /4 条消息 · 1 条工具结果/);
  assert.equal(readFileSync(file, "utf8"), before);

  const second = run("继续");
  assert.equal(second.status, 0, second.stderr);
  const history = JSON.parse(second.stdout.split("\n")[0]);
  assert.deepEqual(history.map(({ role }) => role), ["system", "user", "assistant", "tool", "assistant", "user"]);
  assert.equal(history[2].tool_calls[0].id, history[3].tool_call_id);
  assert.equal(history[4].content, "已查时间");
  const after = readFileSync(file, "utf8");
  assert.ok(after.startsWith(before));
  assert.equal(after.slice(before.length).trimEnd().split("\n").length, 2);

  // 不完整的末行不能静默忽略，更不能在它后面继续拼接新消息。
  writeFileSync(file, after + "{");
  const broken = run("继续");
  assert.notEqual(broken.status, 0);
  assert.match(broken.stderr, /末行不完整/);
  assert.equal(readFileSync(file, "utf8"), after + "{");
});

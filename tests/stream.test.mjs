import assert from "node:assert/strict";
import { test } from "node:test";
import { readStream } from "../packages/llm/llm-openai/src/stream.ts";

const event = (content) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\r\n\r\n`;

test("首段到达时就显示，即使下一段尚未发送，中文也能跨字节分块", { timeout: 5000 }, async () => {
  let sender;
  const body = new ReadableStream({ start(controller) { sender = controller; } });
  const parts = [];
  const first = Promise.withResolvers();
  const result = readStream(new Response(body), (part) => {
    parts.push(part);
    first.resolve();
  });
  for (const byte of Buffer.from(event("北"))) sender.enqueue(Uint8Array.of(byte));
  // 先等到显示“北”的通知，再发送“京”；只在流结束后显示的实现无法通过。
  await Promise.race([first.promise, result]);
  assert.deepEqual(parts, ["北"]);
  sender.enqueue(Buffer.from(event("京") + "data: [DONE]\n\n"));
  sender.close();
  assert.deepEqual(await result, { text: "北京" });
  assert.deepEqual(parts, ["北", "京"]);
});

test("没有结束标记时，已显示的半句不能作为完整回复返回", async () => {
  const parts = [];
  await assert.rejects(readStream(new Response(event("半句")), part => parts.push(part)), /提前结束/);
  assert.deepEqual(parts, ["半句"]);
});

import { createParser } from "eventsource-parser";
import type { LlmResult, ToolCall } from "@my-harness/llm";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

/** 解码完整 SSE 事件：网络分块可能截断一个汉字，也可能包含多个事件。 */
async function* eventData(response: Response) {
  if (!response.body) throw new Error("模型流没有响应正文");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const events: string[] = [];
  const parser = createParser({ onEvent: (event) => events.push(event.data) });
  for await (const bytes of response.body) {
    parser.feed(decoder.decode(bytes, { stream: true }));
    yield* events;
    events.length = 0;
  }
  parser.feed(decoder.decode());
  yield* events;
}

/** 文字增量立即通知 CLI；工具参数只拼接，直到流正常结束才交给 Agent。 */
export async function readStream(response: Response, onText: (part: string) => void): Promise<LlmResult> {
  let text = "";
  let call: ToolCall | undefined;
  let sawChoice = false;
  let finish: string | undefined;
  for await (const data of eventData(response)) {
    if (data === "[DONE]") {
      if (!sawChoice) throw new Error("模型流没有返回任何选项");
      if (call || finish === "tool_calls") {
        if (!call?.id || !call.name || !call.args || (finish && finish !== "tool_calls")) {
          throw new Error("模型流中的工具调用不完整");
        }
        return { toolCall: call, text };
      }
      return { text };
    }

    const chunk: unknown = JSON.parse(data);
    if (!isRecord(chunk)) throw new Error("无效的模型流事件");
    if (isRecord(chunk.error)) throw new Error(String(chunk.error.message ?? "模型流返回错误"));
    if (!Array.isArray(chunk.choices)) throw new Error("模型流缺少 choices");
    // 部分服务在最后单独发送用量统计，不包含文字或工具增量。
    if (chunk.choices.length === 0) continue;
    const choice: unknown = chunk.choices[0];
    if (!isRecord(choice) || !isRecord(choice.delta)) throw new Error("模型流缺少 delta");
    sawChoice = true;
    const delta = choice.delta;
    if (typeof delta.content === "string" && delta.content !== "") {
      text += delta.content;
      onText(delta.content);
    }
    if (delta.tool_calls != null) {
      if (!Array.isArray(delta.tool_calls)) throw new Error("无效的工具调用增量");
      for (const fragment of delta.tool_calls) {
        if (!isRecord(fragment) || fragment.index !== 0) throw new Error("当前每轮只支持一个工具调用");
        call ??= { id: "", name: "", args: "" };
        if (typeof fragment.id === "string") call.id += fragment.id;
        if (isRecord(fragment.function)) {
          if (typeof fragment.function.name === "string") call.name += fragment.function.name;
          if (typeof fragment.function.arguments === "string") call.args += fragment.function.arguments;
        }
      }
    }
    if (choice.finish_reason != null) {
      if (choice.finish_reason !== "stop" && choice.finish_reason !== "tool_calls") {
        throw new Error(`模型未完成回复：${choice.finish_reason}`);
      }
      finish = choice.finish_reason;
    }
  }
  throw new Error("模型流提前结束：未收到 [DONE]");
}

/**
 * OpenAI 规范适配器：用 fetch 调用任意兼容的 /chat/completions。
 * 负责把内部会话消息翻译成接口格式，并把返回结果收成 LlmResult。
 */

import type { Message } from "@my-harness/core-session";
import type { Llm, LlmResult, ToolSchema } from "@my-harness/llm";
import { readStream } from "./stream.ts";

/** 连接任意 OpenAI 兼容接口所需的配置。baseURL 不传时默认官方地址。 */
export type OpenAILlmOptions = {
  apiKey: string;
  model: string;
  baseURL?: string;
};

/**
 * 创建一个走 OpenAI Chat Completions 协议的模型适配器。
 * @param options 密钥、模型名，以及可选的兼容接口地址
 */
export function createOpenAILlm(options: OpenAILlmOptions): Llm {
  const baseURL = (options.baseURL ?? "https://api.openai.com/v1").replace(/\/$/, "");
  return {
    async complete(system, messages, tools, onText) {
      // 按 OpenAI 规范 POST /chat/completions。system 放在消息列表最前面，tools 来自注册表投影出的说明书。
      const response = await fetch(`${baseURL}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${options.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: options.model,
          ...(onText ? { stream: true } : {}),
          ...(onText && tools.length ? { parallel_tool_calls: false } : {}),
          messages: [{ role: "system", content: system }, ...messages.map(toOpenAIMessage)],
          ...(tools.length > 0 ? { tools: tools.map(toOpenAITool) } : {}),
        }),
      });
      if (!response.ok) {
        const error: unknown = await response.json().catch(() => undefined);
        throw new Error(readError(error) ?? `HTTP ${response.status}`);
      }
      if (onText) return readStream(response, onText);
      const payload: unknown = await response.json();
      return readResult(payload);
    },
  };
}

/** 把内部工具说明书转成 OpenAI 的 function tool 格式。 */
function toOpenAITool(tool: ToolSchema): Record<string, unknown> {
  return {
    type: "function",
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    },
  };
}

/** 把内部 Message 转成 OpenAI 消息。tool 和带 toolCalls 的助手消息字段不同。 */
function toOpenAIMessage(message: Message): Record<string, unknown> {
  if (message.role === "tool") {
    return { role: "tool", tool_call_id: message.toolCallId ?? "", content: message.content };
  }
  if (message.toolCalls !== undefined) {
    return {
      role: "assistant",
      content: message.content || null,
      tool_calls: message.toolCalls.map((call) => ({
        id: call.id,
        type: "function",
        function: { name: call.name, arguments: call.args },
      })),
    };
  }
  return { role: message.role, content: message.content };
}

/** 从接口结果里取出工具调用或文本。有 tool_calls 时优先走工具分支。 */
function readResult(payload: unknown): LlmResult {
  const message = readChoiceMessage(payload);
  const toolCall = message.toolCalls[0];
  if (toolCall !== undefined) return { toolCall };
  return { text: message.content };
}

/** 读取 choices[0].message，并抽出文本和合法的 tool_calls。 */
function readChoiceMessage(payload: unknown): {
  content: string;
  toolCalls: { id: string; name: string; args: string }[];
} {
  if (!isRecord(payload) || !Array.isArray(payload.choices) || !isRecord(payload.choices[0])) {
    throw new Error("模型返回缺少 choices[0]");
  }
  const raw = payload.choices[0].message;
  if (!isRecord(raw)) throw new Error("模型返回缺少 message");
  const toolCalls = Array.isArray(raw.tool_calls)
    ? raw.tool_calls.flatMap((item) => {
        if (!isRecord(item) || typeof item.id !== "string" || !isRecord(item.function)) return [];
        if (typeof item.function.name !== "string") return [];
        const args = typeof item.function.arguments === "string" ? item.function.arguments : "{}";
        return [{ id: item.id, name: item.function.name, args }];
      })
    : [];
  return { content: typeof raw.content === "string" ? raw.content : "", toolCalls };
}

/** 尽量读出接口错误信息；读不到时由调用方退回 HTTP 状态码。 */
function readError(payload: unknown): string | undefined {
  if (!isRecord(payload) || !isRecord(payload.error) || typeof payload.error.message !== "string") {
    return undefined;
  }
  return payload.error.message;
}

/** 判断未知值是不是普通对象，供解析外部 JSON 使用。 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

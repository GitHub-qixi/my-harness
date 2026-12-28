/**
 * 模型接口包：循环只依赖这里的 Llm，不关心背后是 mock 还是真实 HTTP 调用。
 */

import type { Message, ToolCall } from "@my-harness/core-session";
import type { ToolSchema } from "@my-harness/core-tools";

export type { ToolCall };
export type { ToolSchema };

/** 模型一次完成的结果：要么直接给文本，要么要求调用一个工具。 */
export type LlmResult = { text: string } | { toolCall: ToolCall; text?: string };

/** 模型适配器接口。传入系统提示词、会话历史和工具说明书，返回文本或工具调用。 */
export interface Llm {
  complete(system: string, messages: readonly Message[], tools: readonly ToolSchema[], onText?: (part: string) => void): Promise<LlmResult>;
}

/**
 * 本地假模型，不访问网络。
 * 用户话里提到时间时假装要求调用 now，其它情况直接回一句收到。
 */
export function createMockLlm(): Llm {
  return {
    async complete(_system, messages, _tools, onText) {
      const last = messages.at(-1);
      if (last?.role === "user" && /time|时间|几点/.test(last.content)) {
        return { toolCall: { id: "mock-now", name: "now", args: "{}" } };
      }
      const text = last?.role === "tool" ? `现在是 ${last.content}` : `收到：${last?.content ?? ""}`;
      onText?.(text);
      return { text };
    },
  };
}

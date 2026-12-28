/**
 * 会话包：定义消息结构，支持纯内存会话和本地 JSONL 会话。
 * Agent 循环把每一轮用户输入、模型回复和工具结果都记在这里。
 */
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";

/** 一次工具调用。id 用来把后续 tool 消息对回这次调用。 */
export type ToolCall = {
  id: string;
  name: string;
  args: string;
};

/** 一条会话消息。role 决定它是用户、助手还是工具结果。 */
export type Message = {
  role: "user" | "assistant" | "tool";
  content: string;
  /** 工具名。仅 tool 消息需要。 */
  name?: string;
  /** 对应的工具调用 id。仅 tool 消息需要，供 OpenAI 规范回传。 */
  toolCallId?: string;
  /** 助手本轮发起的工具调用。有值时表示这条助手消息是在请求工具。 */
  toolCalls?: ToolCall[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isMessage(value: unknown): value is Message {
  if (!isRecord(value) || typeof value.content !== "string") return false;
  switch (value.role) {
    case "user": return true;
    case "assistant":
      return value.toolCalls === undefined || (Array.isArray(value.toolCalls) &&
        value.toolCalls.every((call: unknown) => isRecord(call) && typeof call.id === "string" &&
          typeof call.name === "string" && typeof call.args === "string"));
    case "tool": return typeof value.toolCallId === "string" && typeof value.name === "string";
    default: return false;
  }
}

/** 单个 CLI 写入的追加日志。直接构造时只保存在内存中。 */
export class Session {
  readonly messages: Message[] = [];
  private file?: string;

  /** 恢复已有历史；文件不存在时，从第一条新消息开始记录。 */
  static open(file: string): Session {
    mkdirSync(dirname(file), { recursive: true });
    const session = new Session();
    session.file = file;
    let text: string;
    try {
      text = readFileSync(file, "utf8");
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") return session;
      throw error;
    }
    if (text === "") return session;
    if (!text.endsWith("\n")) throw new Error(`会话文件末行不完整：${file}`);
    for (const [i, line] of text.slice(0, -1).split("\n").entries()) {
      try {
        const message: unknown = JSON.parse(line);
        if (!isMessage(message)) throw new Error("消息字段无效");
        // 恢复只填充内存，不调用 append，否则每次启动都会重复写入。
        session.messages.push(message);
      } catch (cause) {
        throw new Error(`无法恢复会话：${file} 第 ${i + 1} 行`, { cause });
      }
    }
    return session;
  }

  /** 追加一条消息，作为后续模型请求的历史。 */
  append(message: Message): void {
    // 只写本条；若写入失败，内存不前进，调用方也不会把它当成已保存。
    if (this.file !== undefined) appendFileSync(this.file, JSON.stringify(message) + "\n", "utf8");
    this.messages.push(message);
  }
}

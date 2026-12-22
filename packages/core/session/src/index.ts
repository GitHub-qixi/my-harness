/**
 * 会话包：定义消息结构和内存中的追加日志。
 * Agent 循环把每一轮用户输入、模型回复和工具结果都记在这里。
 */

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

/** 内存中的会话日志。只追加，不修改已写入的消息。 */
export class Session {
  readonly messages: Message[] = [];

  /** 追加一条消息，作为后续模型请求的历史。 */
  append(message: Message): void {
    this.messages.push(message);
  }
}

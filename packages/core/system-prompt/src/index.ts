/**
 * 系统提示词组装：把各段说明和当前工具列表拼成一份 system 文本。
 * 循环每次请求模型前调用 assemble，保证提示词和当前可用工具一致。
 */

import type { ToolSchema } from "@my-harness/core-tools";

/** 一段系统提示词。name 用来区分来源，text 是发给模型的正文。 */
export type PromptSection = {
  name: string;
  text: string;
};

/** 按注册顺序保存提示词段落，并在组装时附上当前工具说明。 */
export class SystemPrompt {
  private readonly sections: PromptSection[] = [];

  /**
   * 追加一段提示词。同名重复添加会立刻失败，避免两段互相覆盖却不易发现。
   * @param section 提示词段落
   */
  add(section: PromptSection): void {
    if (this.sections.some((item) => item.name === section.name)) {
      throw new Error(`提示词段落已存在: ${section.name}`);
    }
    this.sections.push(section);
  }

  /**
   * 组装本次请求要用的完整系统提示词。
   * 工具用法以各工具自己的 description 为准，这里只列出当前可用工具。
   * @param tools 当前注册表投影出的工具说明书
   */
  assemble(tools: readonly ToolSchema[]): string {
    const parts = this.sections.map((section) => section.text.trim()).filter((text) => text !== "");
    parts.push(renderTools(tools));
    return parts.join("\n\n");
  }
}

/** 创建一个空的系统提示词组装器。启动时由入口加入具体段落。 */
export function createSystemPrompt(): SystemPrompt {
  return new SystemPrompt();
}

/** 把当前工具列表写成提示词末尾的一段，没有工具时明确说明。 */
function renderTools(tools: readonly ToolSchema[]): string {
  if (tools.length === 0) return "当前没有可用工具。";
  const lines = tools.map((tool) => `- ${tool.name}: ${tool.description}`);
  return ["当前可用工具：", ...lines, "需要这些能力时调用对应工具，不要编造工具结果。"].join("\n");
}

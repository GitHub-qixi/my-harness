/**
 * 工具注册表：每个工具只定义一次，同时带上给模型看的说明书和真正执行的函数。
 * 循环从这里取出 schema 发给模型，模型点名后再按名字执行。
 */

/** 发给模型的工具说明书。不含 execute，避免把实现细节暴露给模型。 */
export type ToolSchema = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
};

/** 一个完整工具：说明书加上真正执行的函数。args 是模型给出的 JSON 字符串。 */
export type ToolDefinition = ToolSchema & {
  execute(args: string): string | Promise<string>;
};

/** 按名字保存已注册工具。循环和模型适配器都只通过它读写工具。 */
export class ToolRegistry {
  private readonly tools = new Map<string, ToolDefinition>();

  /**
   * 注册一个工具。同名重复注册会立刻失败，避免后写的悄悄覆盖先写的。
   * @param tool 完整工具定义
   */
  register(tool: ToolDefinition): void {
    if (this.tools.has(tool.name)) {
      throw new Error(`工具已注册: ${tool.name}`);
    }
    this.tools.set(tool.name, tool);
  }

  /** 抽出当前全部工具的说明书，供模型请求使用。 */
  schemas(): ToolSchema[] {
    return [...this.tools.values()].map(({ name, description, parameters }) => ({
      name,
      description,
      parameters,
    }));
  }

  /**
   * 按模型给出的名字执行工具。找不到时返回说明文字，让模型看到失败原因。
   * @param name 工具名
   * @param args 模型给出的参数 JSON
   */
  async execute(name: string, args: string): Promise<string> {
    const tool = this.tools.get(name);
    if (tool === undefined) return `unknown tool: ${name}`;
    return await tool.execute(args);
  }
}

/** 创建一个空的工具注册表。启动时由入口注册具体工具。 */
export function createToolRegistry(): ToolRegistry {
  return new ToolRegistry();
}

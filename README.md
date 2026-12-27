# my-harness

参考 DeepSeek Harness 架构的最小 Agent 项目。当前目标是先把会话、循环、模型和工具这条主路径跑通。

## 怎么运行

```powershell
pnpm install
pnpm run typecheck
pnpm run dev
```

启动后可以连续输入。输入 `exit` 或 `quit` 结束。

也可以先带上第一句问题，回答后再继续聊：

```powershell
pnpm exec tsx apps/cli/src/index.ts "你好"
```

真实调用需要项目根目录 `.env` 提供：

- `OPENAI_API_KEY`
- `OPENAI_MODEL`
- 可选：`OPENAI_BASE_URL`

## 当前进度

已完成：

- pnpm monorepo，按 DSH 方式把代码放到 `apps/` 和 `packages/`
- 内存会话日志 `packages/core/session`
- Agent 接口 `packages/core/agent`
- 默认循环 `packages/core/agent-loop`：问模型，若要调工具就执行后再问
- 工具注册表 `packages/core/tools`：每个工具只定义一次，说明书和执行函数放在一起
- 系统提示词 `packages/core/system-prompt`：每次请求组装角色说明和当前可用工具
- 模型接口 `packages/llm/llm`，以及 OpenAI 兼容适配器 `packages/llm/llm-openai`
- CLI 入口 `apps/cli`：读取配置、注册 `now` 工具和提示词，并在同一个会话里连续提问

当前能做：

- 启动后在同一个 Session 里连续提问
- 后一轮能看到前一轮的会话历史
- 输入 `exit` 或 `quit` 后结束
- 每次请求都带上系统提示词
- 调用 OpenAI 兼容模型
- 模型可以调用已注册的 `now` 工具，再根据工具结果给出回答

还没有：

- 读文件这类真正有用的工具
- 会话落盘
- 流式输出

## 下一步

1. 第一个真正有用的工具：读文件
2. 会话落盘

对应 Issue：`#3`、`#4`。`#1` 系统提示词和 `#2` CLI 多轮对话已完成。

## 代码放哪

- `apps/cli`：启动入口，负责读配置、注册工具和提示词段落，并循环读取用户输入
- `packages/core/session`：会话消息和内存日志
- `packages/core/agent`：Agent 对外接口
- `packages/core/agent-loop`：默认循环
- `packages/core/tools`：工具注册、列出 schema、按名字执行
- `packages/core/system-prompt`：组装系统提示词和当前可用工具
- `packages/llm/llm`：模型接口
- `packages/llm/llm-openai`：OpenAI 兼容 HTTP 调用

一次运行的路径是：CLI 注册工具和提示词并创建一次 Agent，然后循环读取用户输入。每一轮都把用户消息写入同一个 session，再把系统提示词、会话历史和工具说明书发给模型。模型若要求调工具，循环执行后把结果写回 session，继续问模型，直到得到文本回复。

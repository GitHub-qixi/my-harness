# my-harness

参考 DeepSeek Harness 架构的最小 Agent 项目。当前目标是先把会话、循环、模型和工具这条主路径跑通。

## 怎么运行

```powershell
pnpm install
pnpm run typecheck
pnpm run dev
```

启动后可以连续输入，模型回复边生成边显示。CLI 需要模型服务支持 OpenAI Chat Completions 的 SSE 流式响应。输入 `exit` 或 `quit` 结束。

从同一目录启动会自动续聊。每条完整消息（含工具请求和结果）单独追加到 `.my-harness/session.jsonl`，重启时读回，不会重复写入。一个目录同时只运行一个 CLI；退出后移走该文件即可开始新会话。会话文件不提交到 Git。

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
- 会话日志 `packages/core/session`：支持纯内存和本地 JSONL 文件
- Agent 接口 `packages/core/agent`
- 默认循环 `packages/core/agent-loop`：问模型，若要调工具就执行后再问
- 工具注册表 `packages/core/tools`：只负责注册、列出 schema、按名字执行
- 时间工具 `packages/tool-now`：简单工具，说明书、注册和执行放在同一个包里
- 文件工具 `packages/fs/tool-fs`：简单工具 `read_file`，说明书、注册和执行放在同一个包里
- 系统提示词 `packages/core/system-prompt`：每次请求组装角色说明和当前可用工具
- 模型接口 `packages/llm/llm`，以及 OpenAI 兼容适配器 `packages/llm/llm-openai`
- CLI 入口 `apps/cli`：读取配置，组装工具包和提示词，并在同一个会话里连续提问

当前能做：

- 启动后在同一个 Session 里连续提问
- 后一轮能看到前一轮的会话历史
- 输入 `exit` 或 `quit` 后结束
- 每次请求都带上系统提示词
- 调用 OpenAI 兼容模型
- 模型可以调用已注册的 `now` 工具，再根据工具结果给出回答
- 模型可以请求读取指定文件，循环执行后把文件内容写回会话

- CLI 逐段显示回复，完整助手消息只保存一次。工具参数收齐后才执行；断流会报错，不把半截回复当成完整消息

## 下一步

[#5 流式输出](https://github.com/GitHub-qixi/my-harness/issues/5) 已实现。可运行 `node --import tsx --test tests/*.test.mjs` 验证流式输出、工具调用和会话恢复，无需 API Key。

## 代码放哪

- `apps/cli`：启动入口，负责读配置、组装工具包和提示词段落，并循环读取用户输入
- `packages/core/session`：会话消息、本地追加写入和历史恢复
- `packages/core/agent`：Agent 对外接口
- `packages/core/agent-loop`：默认循环
- `packages/core/tools`：工具注册、列出 schema、按名字执行
- `packages/tool-now`：`now` 工具
- `packages/fs/tool-fs`：`read_file` 工具
- `packages/core/system-prompt`：组装系统提示词和当前可用工具
- `packages/llm/llm`：模型接口
- `packages/llm/llm-openai`：OpenAI 兼容 HTTP 调用

一次运行的路径是：CLI 创建工具表，挂上 `now` 和 `read_file`，再登记提示词并创建一次 Agent，然后循环读取用户输入。每一轮都把用户消息写入同一个 session，再把系统提示词、会话历史和工具说明书发给模型。模型若要求调工具，循环执行后把结果写回 session，继续问模型，直到得到文本回复。

## 工具怎么拆

参考 DSH：简单工具和可替换能力不是同一种拆法。

- 简单工具单独成包。说明书、注册和执行放在同一个工具包里。现在的 `now` 和 `read_file` 都属于这一类。
- `packages/core/tools` 只做注册表，不写具体工具。
- CLI 只组装工具包，不内联工具实现。
- 文件系统这类能力，要等到出现写文件、换后端或沙箱，并且会被多个工具共用时，再拆成定义、本地实现和工具消费。当前只有读文件，先不拆这层。

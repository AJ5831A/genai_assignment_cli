# Scaler Cloner Agent — End-to-End Architecture

A conversational CLI agent that clones the Scaler Academy homepage. The user
chats in a full-screen TUI, the agent reasons step by step, calls tools, and
writes a working `index.html` + `style.css` + `script.js` into `./output/`.

This document walks the entire codebase module by module, explains why each
piece exists, and shows how a single user prompt flows through the system.

---

## 1. The 30-second mental model

```
              ┌─────────────────────────────────────────────────────────┐
              │                       index.js                          │
              │  Composition root — instantiates everything, wires DI   │
              └────────────────────────────┬────────────────────────────┘
                                           │
                          ┌────────────────┼────────────────┐
                          ▼                ▼                ▼
                     ┌─────────┐     ┌──────────┐     ┌─────────────┐
                     │ ChatCLI │◄───►│  Agent   │◄───►│ ToolRegistry│
                     │  (TUI)  │     │  (loop)  │     │   (tools)   │
                     └────┬────┘     └────┬─────┘     └─────────────┘
                          │               │
                  ┌───────┴────┐     ┌────┴────────┐
                  ▼            ▼     ▼             ▼
              ┌────────┐  ┌─────────┐ ┌───────────┐ ┌──────────────┐
              │ Screen │  │InputBox │ │OpenAIClient│ │VisionInbox  │
              │  (TUI) │  │ (input) │ │ (LLM call) │ │ (image bus) │
              └────────┘  └─────────┘ └───────────┘ └──────────────┘
```

Two concerns are kept strictly separate:

1. **The TUI** (`Screen`, `InputBox`, `ChatCLI`, `StepLogger`) — owns the
   terminal, draws the rounded input box, prints the step trace into a
   scroll region above. Knows nothing about OpenAI.
2. **The agent** (`Agent`, `StepParser`, `ConversationHistory`, `LLMClient`,
   `Tool`, `ToolRegistry`) — runs the START/THINK/TOOL/OBSERVE/OUTPUT loop.
   Knows nothing about the terminal.

The composition root in `index.js` is the only place that imports concrete
classes from both halves and stitches them together.

---

## 2. End-to-end flow of one user prompt

User types `Pls clone the Scaler homepage.` and hits Enter.

```
1. InputBox._handleInput              → resolves InputBox.prompt()
2. ChatCLI                            → logger.userEcho(line)
3. ChatCLI                            → input.setBusy(true)        (orange spinner starts)
4. ChatCLI                            → agent.run(history, line)
5. Agent.run                          → history.addUser(line)
6.   loop iteration 1:
7.     llm.complete(messages)         → OpenAI Chat Completions, response_format json_object
8.     parser.parse(raw)              → { step: "START", content: "..." }
9.     logger.step(step)              → printed in scroll region above input
10.    history.addAssistant(...)
11.  loop iteration 2:
12.    llm.complete                   → { step: "THINK", ... }
13.  loop iteration 3:
14.    llm.complete                   → { step: "TOOL", tool_name: "fetchRendered", tool_args: "..." }
15.    invokeTool                     → FetchRenderedTool.run(url)
16.    history.addObservation(text)   → fed back as a user message
17.  loop iteration 4:
18.    llm.complete                   → { step: "TOOL", tool_name: "fetchScreenshot", ... }
19.    invokeTool                     → FetchScreenshotTool: downloads PNG, base64-encodes,
20.                                     pushes data: URL into VisionInbox
21.  loop iteration 5:
22.    llm.complete                   → OpenAIClient drains VisionInbox, attaches the
23.                                     screenshot as an image_url block on the latest user
24.                                     message → model literally sees the page
25.    → { step: "THINK", ... } (multiple THINKs about colors/layout)
26.  loop iteration N:
27.    { step: "TOOL", tool_name: "writeFile", tool_args: {path, content} }
28.    → WriteFileTool writes index.html into ./output (sandboxed)
29.    (repeat for style.css and script.js)
30.  loop iteration N+:
31.    { step: "OUTPUT", content: "Built three files..." }
32. ChatCLI                           → input.setBusy(false)
33. InputBox shows placeholder again, waits for next prompt
```

Conversation history persists across user turns, so a follow-up like
"make the hero gradient purple" sees everything that happened above and can
`readFile` + `writeFile` to make a targeted change.

---

## 3. Directory layout

```
scaler-cloner-agent/
├── index.js                          ← composition root
├── package.json                      ← deps: openai, axios, dotenv
├── .env / .env.example               ← OPENAI_API_KEY, MODEL, OUTPUT_DIR, MAX_ITERATIONS
├── prompts/system.md                 ← the system prompt with {{TOOLS}} placeholder
├── output/                           ← generated index.html / style.css / script.js
├── docs/ARCHITECTURE.md              ← this file
└── src/
    ├── config/
    │   └── Config.js
    ├── llm/
    │   ├── LLMClient.js              ← interface
    │   ├── OpenAIClient.js           ← implementation (with vision)
    │   └── VisionInbox.js            ← screenshot data-URL mailbox
    ├── tools/
    │   ├── Tool.js                   ← base class
    │   ├── ToolRegistry.js           ← register / lookup / describe()
    │   ├── WriteFileTool.js
    │   ├── ReadFileTool.js
    │   ├── MakeDirTool.js
    │   ├── ListDirTool.js
    │   ├── ExecCommandTool.js
    │   ├── FetchRenderedTool.js      ← r.jina.ai
    │   └── FetchScreenshotTool.js    ← thum.io / microlink, base64
    ├── agent/
    │   ├── Agent.js                  ← the reasoning loop
    │   ├── StepParser.js             ← tolerant JSON parsing
    │   └── ConversationHistory.js    ← persists across user turns
    ├── cli/
    │   ├── ChatCLI.js                ← top-level CLI orchestration
    │   ├── Screen.js                 ← alt screen, scroll region, banner, ring buffer
    │   └── InputBox.js               ← rounded input, pulsing spinner, history
    └── logging/
        └── StepLogger.js             ← coloured step printer
```

---

## 4. SOLID alignment

- **S**ingle responsibility: one class per file, one job per class. The CLI
  doesn't know OpenAI exists; the agent doesn't know `readline`/`Screen`
  exists; tools don't know either of them exists.
- **O**pen/closed: adding a new capability is a new `Tool` subclass plus one
  `tools.register(...)` line in `index.js`. No existing class changes. The
  prompt picks up new tools automatically because the `{{TOOLS}}` block is
  rendered from `ToolRegistry.describe()`.
- **L**iskov: every tool is a drop-in `Tool` subclass and is invoked
  through `tool.run(args)` regardless of what it does.
- **I**nterface segregation: `LLMClient` exposes one method (`complete`).
  `Tool` exposes one method (`run`). No fat interfaces.
- **D**ependency inversion: `Agent` and `ChatCLI` depend on abstractions
  (`LLMClient`, `ToolRegistry`, `StepLogger`, `InputBox`) and receive them
  as constructor args. `index.js` is the only place that `new`s anything
  concrete.

---

## 5. Module reference

### 5.1 `index.js` — composition root

The only place that instantiates concrete classes from every layer. Reads
config, creates a `VisionInbox`, registers every tool, loads the system
prompt and substitutes `{{TOOLS}}` with `ToolRegistry.describe()`,
constructs the agent and CLI, and starts the loop.

This is intentionally the only module with a long import list. Everywhere
else, dependencies arrive via constructor args.

Key wiring detail: the `VisionInbox` is shared between
`FetchScreenshotTool` (writer) and `OpenAIClient` (reader). That's how a
screenshot captured during a TOOL step ends up attached as an image to the
very next LLM call.

---

### 5.2 `src/config/Config.js`

Single place that reads `process.env`. Loaded with `dotenv/config` at the
top of the file so the rest of the codebase never has to think about it.

Exposed properties:

| Field          | Env var           | Default     |
| -------------- | ----------------- | ----------- |
| `openaiApiKey` | `OPENAI_API_KEY`  | _required_  |
| `model`        | `MODEL`           | `gpt-5`     |
| `outputDir`    | `OUTPUT_DIR`      | `./output`  |
| `maxIterations`| `MAX_ITERATIONS`  | `30`        |

Throws on construction if the API key is missing — fail-fast at startup
rather than mid-conversation.

---

### 5.3 `src/llm/LLMClient.js`

Abstract base class. The agent talks to this interface only. Single method:

```js
async complete(messages) { /* returns string */ }
```

Calling the base implementation throws — concrete subclasses must override.

This is the `D` and `I` of SOLID. Swapping to Anthropic, Gemini, or a local
model later means writing one new class with one method.

---

### 5.4 `src/llm/OpenAIClient.js`

Concrete `LLMClient` backed by the official `openai` SDK.

Two non-trivial behaviors:

1. **JSON mode**. Calls are sent with `response_format: { type: 'json_object' }`
   so the model is forced to reply with a single JSON object. The
   `StepParser` then validates it has a `step` field.
2. **Vision attach**. Before each call, drains the `VisionInbox`. If any
   image data URLs are pending, it rewrites the most recent user message
   into a multimodal `[{type: 'text'}, {type: 'image_url'}]` content array.
   That's how screenshots become visible to the model.

Errors are not caught here — they bubble up to `Agent._completeWithRetry`
which has the retry policy.

---

### 5.5 `src/llm/VisionInbox.js`

Tiny mailbox shared by `FetchScreenshotTool` and `OpenAIClient`. Two
methods: `push(url)` and `drain()`. Drain returns and clears.

Why not have the tool call OpenAI directly? Because tools are meant to
return strings that become OBSERVE messages — they don't know about the
LLM. The inbox lets a tool stage an image for the *next* turn without
coupling to the LLM client.

---

### 5.6 `src/tools/Tool.js`

The base class for every tool. Two fields and one method:

```js
class Tool {
  constructor(name, description) { ... }
  async run(args) { ... }
}
```

`name` is the identifier the model uses in its TOOL step. `description` is
shown to the model verbatim in the system prompt — it's the docstring the
agent reads to decide when to call this tool.

---

### 5.7 `src/tools/ToolRegistry.js`

A `Map<string, Tool>` plus three methods:

- `register(tool)` — add a tool. Called from `index.js` only.
- `get(name)` / `has(name)` — used by `Agent.invokeTool`.
- `describe()` — renders all tools as a numbered list. Substituted into
  `{{TOOLS}}` in the system prompt at startup.

This is the open/closed seam. New tool = one register call, no other edits.

---

### 5.8 `src/tools/*Tool.js` — capabilities

All file-touching tools sandbox themselves to `outputDir` by resolving the
agent's relative path and refusing anything outside.

| Tool                  | What it does                                                                 |
| --------------------- | ---------------------------------------------------------------------------- |
| `WriteFileTool`       | `fs.writeFile` inside `outputDir`. Args: `{path, content}` JSON string.      |
| `ReadFileTool`        | `fs.readFile` inside `outputDir`. Args: relative path.                        |
| `MakeDirTool`         | `fs.mkdir` recursive inside `outputDir`. Args: relative path.                 |
| `ListDirTool`         | `fs.readdir` inside `outputDir`. Args: relative path or `.` for the root.    |
| `ExecCommandTool`     | `child_process.exec`, allowlist: `mkdir, ls, open, echo, pwd, cat`.          |
| `FetchRenderedTool`   | `axios.get('https://r.jina.ai/' + url)` — JS-rendered DOM as text. Truncated to 18KB. |
| `FetchScreenshotTool` | Downloads PNG ourselves via `axios`, base64-encodes, pushes `data:` URL into `VisionInbox`. Falls back from thum.io to microlink.io. Returns a soft error string if both fail. |

The screenshot is downloaded server-side, not handed off as a third-party
URL, because OpenAI's image fetcher would time out on heavy pages.

---

### 5.9 `src/agent/StepParser.js`

The model is instructed to emit one JSON object per turn. Sometimes it
wraps it in markdown fences anyway. The parser:

1. Strips ` ```json ... ``` ` fences if present.
2. Tries `JSON.parse`.
3. Validates that `step` is a non-empty field.

Returns a tagged result: `{ ok: true, value }` or `{ ok: false, error }`.
Never throws. The agent uses the error message to re-prompt the model
("your previous reply was not valid JSON, retry with a single object").

---

### 5.10 `src/agent/ConversationHistory.js`

Owns the running list of messages. Persists across user turns so follow-up
prompts can reference earlier work.

Three append methods:

- `addUser(content)` — user input.
- `addAssistant(content)` — what the model just said (always stored
  stringified so the model sees consistent JSON formatting).
- `addObservation(content)` — tool results. Wrapped as a `user`-role
  message containing `{step: "OBSERVE", content}` so any provider accepts
  it without needing a special role.

`all()` returns the array unchanged for `LLMClient.complete`.

---

### 5.11 `src/agent/Agent.js`

The reasoning loop. Single public method:

```js
async run(history, userInput)
```

Per iteration:

1. `_completeWithRetry(history)` — calls the LLM with up to 2 retries and
   exponential backoff. On final failure, returns the error to the loop as
   a synthetic OBSERVE so the agent can try a different approach.
2. `parser.parse(raw)` — recover from bad JSON by re-prompting.
3. `logger.step(step)` — print one coloured line into the scroll region.
4. If `step.step === 'TOOL'`, call `invokeTool(step)` and feed the result
   back as an observation. Tool exceptions become observation strings, so
   one bad tool call doesn't crash the turn.
5. If `step.step === 'OUTPUT'`, return its content. Caller (`ChatCLI`)
   then unsets `busy` and prompts again.
6. Hard cap at `MAX_ITERATIONS` so a runaway loop can't run forever.

The agent never imports a concrete LLM, tool, or terminal class — only the
abstractions injected through its constructor.

---

### 5.12 `src/cli/Screen.js`

Owns the terminal. Responsibilities:

- Switch into the **alt screen buffer** on start (`\x1b[?1049h`) and back
  out on stop. This hides the npm `> node index.js` noise and gives us a
  blank canvas without trampling the user's previous shell scroll.
- Set a **scroll region** (`\x1b[1;Nr`) covering everything except the
  bottom 3 rows, where the input box lives. Calling `print()` at the
  bottom of that region triggers a scroll, leaving the input box rock
  solid at the bottom.
- Print the **"STRAIGHT FROM PILANI" banner** in alternating purple/cyan
  block letters on launch. Falls back to a smaller boxed version if the
  terminal is narrower than the wide banner.
- Maintain a **ring buffer** of the last 400 printed lines and replay them
  on `process.stdout.on('resize')`. Without this, the layout falls apart
  whenever you resize the terminal.
- Provide `setInputRenderer(fn)` so the `InputBox` can register its
  redraw callback. Each `print()` then calls `redrawInput()` so the box
  re-renders every time something is logged.

Hooks `SIGINT` and `process.on('exit')` to make sure the alt screen and
cursor are restored even on Ctrl-C.

---

### 5.13 `src/cli/InputBox.js`

The rounded input widget at the bottom. Three states:

- **Idle** — dim placeholder, blinking block cursor, accepts typing.
- **Busy** — pulsing-orange border + Braille spinner + a random gerund
  (`Pondering`, `Wrangling`, `Conjuring`...) that rotates every 2.2s, plus
  an elapsed seconds counter. Keystrokes are ignored.
- **Submit** — Enter resolves the pending `prompt()` Promise and clears the
  buffer.

Implementation notes:

- Uses raw mode (`process.stdin.setRawMode(true)`) for character-level
  control.
- A small **CSI parser** swallows escape sequences (`\x1b[A`, `\x1b[B`,
  mouse wheel codes, ...) so they don't leak into the input as `[B`
  garbage. Up/Down arrow walks command history (last 100 entries).
- Two `setInterval` timers when busy: 90ms for spinner+pulse frame, 2.2s
  for verb rotation. Both cleared on `setBusy(false)` and `detach()`.
- `render()` writes border/middle/border absolutely-positioned at the
  bottom of the terminal, which is what makes it stay put while the
  scroll region above moves.

`prompt()` returns a Promise that resolves with the next submitted line
(or `null` on Ctrl-D). `ChatCLI` `await`s this in its main loop.

---

### 5.14 `src/cli/ChatCLI.js`

Thin orchestrator that ties Screen + InputBox + Agent together:

```js
while (true) {
  const line = await input.prompt();
  if (!line || line === 'exit') break;
  logger.userEcho(line);
  input.setBusy(true);
  try   { await agent.run(history, line); }
  catch { logger.error(...); }
  finally { input.setBusy(false); }
}
```

Doesn't know what the agent does. Doesn't know which LLM is wired up.
Doesn't know which tools exist.

---

### 5.15 `src/logging/StepLogger.js`

Pretty-prints each step of the agent loop. When `attach(screen)` is called,
all output goes through `screen.print()` so it lands in the scroll region
above the input box. Without a Screen attached, falls back to `console.log`
so the class is still useful in tests or one-off scripts.

Each step gets a glyph and a colour:

```
▶ START        cyan
🧠 THINK       yellow
🔧 TOOL        magenta
✓ OBSERVE      green (dim body)
✅ OUTPUT      bold green
✗ error        red
you ›          gray (user echo)
```

Long values are truncated to 140 chars with `…` so the trace stays
readable.

---

### 5.16 `prompts/system.md`

The agent's system prompt. Lives as a real Markdown file rather than a
giant template literal so it's easy to edit and review.

Key contents:

1. **Output protocol** — strict JSON, one step per turn, no markdown,
   never produce OBSERVE yourself.
2. **Tools** — `{{TOOLS}}` placeholder, replaced at startup by
   `ToolRegistry.describe()`.
3. **The cloning task** — required sections (Header, Hero, Footer), copy,
   and styling guidance.
4. **Mandatory research phase** — agent MUST call `fetchRendered`, then
   `fetchScreenshot`, then THINK at least twice about colors/layout
   *before* any `writeFile`. Forbids placeholder copy.
5. **Follow-up turns** — for tweaks, use `readFile` + `writeFile`, no
   need to re-fetch screenshots.

Editing this file changes agent behavior with no code change.

---

## 6. Where errors are handled

| Failure                              | Where caught                              | What happens                                                |
| ------------------------------------ | ----------------------------------------- | ----------------------------------------------------------- |
| Missing `OPENAI_API_KEY`             | `Config` constructor                      | Throws on startup, process exits with friendly message.     |
| LLM call timeout / 5xx / bad image   | `Agent._completeWithRetry`                | Retries twice with backoff. On final fail, OBSERVE the error so the agent can adjust. |
| Model returns malformed JSON         | `StepParser.parse` → `Agent.run`          | OBSERVE the error message, ask the model to retry with valid JSON. |
| Tool throws (file write, network…)   | `Agent.invokeTool`                        | Returns `Tool 'X' failed: <message>` as the OBSERVE.        |
| Screenshot service times out         | `FetchScreenshotTool` (provider fallback) | Tries microlink.io. If still failing, returns a soft message and the agent proceeds without the image. |
| Path escape in file tools            | Each fs tool                              | Throws a refusal error before touching disk.               |
| Disallowed shell command             | `ExecCommandTool`                         | Throws with the allowlist included in the message.          |
| Ctrl-C                               | `Screen.start` SIGINT handler             | Restores cursor + alt screen, exits cleanly.                |
| Terminal resize                      | `Screen._handleResize`                    | Re-applies scroll region, replays ring buffer, redraws box. |

---

## 7. Adding a new tool (worked example)

Goal: add a tool that prettifies the generated HTML with `prettier`.

1. Create `src/tools/FormatHtmlTool.js`:

```js
import { Tool } from './Tool.js';
import prettier from 'prettier';
import fs from 'node:fs/promises';
import path from 'node:path';

export class FormatHtmlTool extends Tool {
  constructor(outputDir) {
    super(
      'formatHtml',
      'Format an HTML file in place using prettier. Args: relative path string.'
    );
    this.outputDir = path.resolve(outputDir);
  }
  async run(args) {
    const rel = String(args).trim();
    const abs = path.resolve(this.outputDir, rel);
    if (!abs.startsWith(this.outputDir)) {
      throw new Error(`Refusing to format outside output: ${rel}`);
    }
    const src = await fs.readFile(abs, 'utf8');
    const out = await prettier.format(src, { parser: 'html' });
    await fs.writeFile(abs, out, 'utf8');
    return `Formatted ${rel} (${out.length} chars).`;
  }
}
```

2. Register it in `index.js`:

```js
import { FormatHtmlTool } from './src/tools/FormatHtmlTool.js';
tools.register(new FormatHtmlTool(config.outputDir));
```

That's it. The system prompt's `{{TOOLS}}` block will include `formatHtml`
on the next run because `ToolRegistry.describe()` regenerates from
whatever is registered. No other code changes anywhere.

---

## 8. Extending to other models or providers

Adding a new LLM backend is one new file:

```js
// src/llm/AnthropicClient.js
import Anthropic from '@anthropic-ai/sdk';
import { LLMClient } from './LLMClient.js';

export class AnthropicClient extends LLMClient {
  constructor({ apiKey, model }) {
    super();
    this.client = new Anthropic({ apiKey });
    this.model = model;
  }
  async complete(messages) {
    const res = await this.client.messages.create({
      model: this.model,
      messages: convert(messages),
      max_tokens: 4096,
    });
    return res.content[0].text;
  }
}
```

Then in `index.js` swap `OpenAIClient` for `AnthropicClient`. Nothing else
changes. The `Agent`, every tool, the CLI, the parser, the history — all
untouched.

---

## 9. Configuration reference

All via `.env` (loaded by `dotenv/config` inside `Config.js`):

| Variable          | Default     | Purpose                                                |
| ----------------- | ----------- | ------------------------------------------------------ |
| `OPENAI_API_KEY`  | _required_  | OpenAI auth.                                           |
| `MODEL`           | `gpt-5`     | Model id. Override to whatever your account has.       |
| `OUTPUT_DIR`      | `./output`  | Where the cloned site is written.                      |
| `MAX_ITERATIONS`  | `30`        | Cap on agent steps per user turn.                      |

`.env.example` ships with these documented and commented out where
optional.

---

## 10. Running and debugging

```bash
npm install
cp .env.example .env       # paste OPENAI_API_KEY
npm start -s               # the -s suppresses npm's own start banner
```

If you want to skip the TUI entirely while debugging the agent loop,
remove `logger.attach(screen)` in `ChatCLI.start` — `StepLogger` falls
back to `console.log` and prints inline. Useful when piping output.

To trace prompt content sent to the model, drop a `console.error(JSON.stringify(messages, null, 2))`
inside `OpenAIClient.complete`. Stderr won't fight the alt screen for
visible space — view it with `npm start -s 2> trace.log` in another
terminal.

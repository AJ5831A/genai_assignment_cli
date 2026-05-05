// index.js
// Composition root. The only place that knows about every concrete class —
// it wires them together and starts the CLI. Following Dependency Inversion,
// the agent and CLI receive their collaborators as constructor args and
// never reach for them directly.

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Config } from './src/config/Config.js';
import { OpenAIClient } from './src/llm/OpenAIClient.js';
import { VisionInbox } from './src/llm/VisionInbox.js';
import { ToolRegistry } from './src/tools/ToolRegistry.js';
import { WriteFileTool } from './src/tools/WriteFileTool.js';
import { ReadFileTool } from './src/tools/ReadFileTool.js';
import { MakeDirTool } from './src/tools/MakeDirTool.js';
import { ListDirTool } from './src/tools/ListDirTool.js';
import { ExecCommandTool } from './src/tools/ExecCommandTool.js';
import { FetchRenderedTool } from './src/tools/FetchRenderedTool.js';
import { FetchScreenshotTool } from './src/tools/FetchScreenshotTool.js';
import { StepParser } from './src/agent/StepParser.js';
import { ConversationHistory } from './src/agent/ConversationHistory.js';
import { Agent } from './src/agent/Agent.js';
import { StepLogger } from './src/logging/StepLogger.js';
import { ChatCLI } from './src/cli/ChatCLI.js';

async function main() {
  const config = new Config();

  const here = path.dirname(fileURLToPath(import.meta.url));
  await fs.mkdir(path.resolve(here, config.outputDir), { recursive: true });

  const visionInbox = new VisionInbox();

  const tools = new ToolRegistry();
  tools.register(new WriteFileTool(config.outputDir));
  tools.register(new ReadFileTool(config.outputDir));
  tools.register(new MakeDirTool(config.outputDir));
  tools.register(new ListDirTool(config.outputDir));
  tools.register(new ExecCommandTool());
  tools.register(new FetchRenderedTool());
  tools.register(new FetchScreenshotTool({ visionInbox }));

  const promptTemplate = await fs.readFile(
    path.resolve(here, 'prompts/system.md'),
    'utf8'
  );
  const systemPrompt = promptTemplate.replace('{{TOOLS}}', tools.describe());

  const llm = new OpenAIClient({
    apiKey: config.openaiApiKey,
    model: config.model,
    visionInbox,
  });
  const parser = new StepParser();
  const logger = new StepLogger();
  const history = new ConversationHistory(systemPrompt);

  const agent = new Agent({
    llm,
    tools,
    parser,
    logger,
    maxIterations: config.maxIterations,
  });

  const cli = new ChatCLI({ agent, history, logger });
  await cli.start();
}

main().catch((e) => {
  console.error(`Fatal: ${e.message}`);
  process.exit(1);
});

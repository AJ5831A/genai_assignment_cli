// Agent.js
// The reasoning loop. Asks the LLM for one step at a time, dispatches TOOL
// steps to the registry, feeds OBSERVE results back, and stops on OUTPUT.
// Knows nothing about OpenAI specifically (talks to LLMClient) and nothing
// about the terminal (talks to StepLogger). LLM errors are caught and fed
// back as observations so a transient failure doesn't kill the whole turn.

const MAX_LLM_RETRIES = 2;

export class Agent {
  constructor({ llm, tools, parser, logger, maxIterations }) {
    this.llm = llm;
    this.tools = tools;
    this.parser = parser;
    this.logger = logger;
    this.maxIterations = maxIterations;
  }

  async run(history, userInput) {
    history.addUser(userInput);

    for (let i = 0; i < this.maxIterations; i++) {
      let raw;
      try {
        raw = await this._completeWithRetry(history);
      } catch (e) {
        this.logger.error(`LLM call failed: ${e.message}. Telling agent to retry.`);
        history.addObservation(
          `Your previous step caused an upstream error: ${e.message}. ` +
          `If a screenshot tool was the culprit, do not call it again — reason from fetchRendered output and proceed with writeFile. Reply with one JSON step.`
        );
        continue;
      }

      const parsed = this.parser.parse(raw);
      if (!parsed.ok) {
        this.logger.error(`Bad response: ${parsed.error}. Asking model to retry.`);
        history.addAssistant(raw ?? '');
        history.addObservation(
          `Your previous reply was not valid. ${parsed.error} Reply with a single JSON object matching the required schema.`
        );
        continue;
      }

      const step = parsed.value;
      history.addAssistant(JSON.stringify(step));
      this.logger.step(step);

      if (step.step === 'TOOL') {
        const result = await this.invokeTool(step);
        history.addObservation(result);
        this.logger.step({ step: 'OBSERVE', content: result });
        continue;
      }

      if (step.step === 'OUTPUT') {
        return step.content || '';
      }
    }

    this.logger.error(`Hit max iterations (${this.maxIterations}). Stopping this turn.`);
    return '(stopped: max iterations reached)';
  }

  async _completeWithRetry(history) {
    let lastErr;
    for (let attempt = 0; attempt <= MAX_LLM_RETRIES; attempt++) {
      try {
        return await this.llm.complete(history.all());
      } catch (e) {
        lastErr = e;
        if (attempt < MAX_LLM_RETRIES) {
          await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
        }
      }
    }
    throw lastErr;
  }

  async invokeTool(step) {
    const tool = this.tools.get(step.tool_name);
    if (!tool) {
      return `Tool '${step.tool_name}' is not registered. Available: ${this.tools
        .list()
        .map((t) => t.name)
        .join(', ')}.`;
    }
    try {
      return await tool.run(step.tool_args);
    } catch (e) {
      return `Tool '${step.tool_name}' failed: ${e.message}`;
    }
  }
}

// LLMClient.js
// Interface every LLM provider must implement. The agent depends on this
// shape only — swapping OpenAI for Anthropic later means writing a new class
// that implements complete(messages) and nothing else changes.

export class LLMClient {
  // eslint-disable-next-line no-unused-vars
  async complete(messages) {
    throw new Error('LLMClient.complete() must be implemented by a subclass.');
  }
}

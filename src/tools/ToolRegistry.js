// ToolRegistry.js
// Holds the set of tools the agent is allowed to call. Adding a new
// capability is one new Tool subclass and one register() call in index.js.
// The Agent class never imports concrete tools — it only sees the registry.

export class ToolRegistry {
  constructor() {
    this.tools = new Map();
  }

  register(tool) {
    this.tools.set(tool.name, tool);
  }

  has(name) {
    return this.tools.has(name);
  }

  get(name) {
    return this.tools.get(name);
  }

  list() {
    return Array.from(this.tools.values());
  }

  // Renders tool descriptions as a simple bulleted list so the system prompt
  // can drop them straight in without templating gymnastics.
  describe() {
    return this.list()
      .map((t, i) => `${i + 1}. ${t.name}: ${t.description}`)
      .join('\n');
  }
}

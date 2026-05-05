// Tool.js
// Base class for every tool the agent can call. A tool exposes a name, a
// one-line description (used in the system prompt), and a run(args) method
// that returns a string the agent will see as an OBSERVE result.

export class Tool {
  constructor(name, description) {
    this.name = name;
    this.description = description;
  }

  // eslint-disable-next-line no-unused-vars
  async run(args) {
    throw new Error(`Tool ${this.name} must implement run(args).`);
  }
}

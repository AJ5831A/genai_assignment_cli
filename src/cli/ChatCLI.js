// ChatCLI.js
// Conversational shell rendered as a full-screen TUI. Owns nothing about the
// agent's reasoning — collects user input via InputBox, hands it to Agent,
// and lets the StepLogger print into the scroll region above. Toggles the
// pulsing-orange "thinking" animation while the agent is working.

import { Screen } from './Screen.js';
import { InputBox } from './InputBox.js';

export class ChatCLI {
  constructor({ agent, history, logger }) {
    this.agent = agent;
    this.history = history;
    this.logger = logger;
  }

  async start() {
    const screen = new Screen({ inputHeight: 3 });
    screen.start();
    screen.banner();

    this.logger.attach(screen);

    const input = new InputBox({
      screen,
      placeholder: 'Ask the agent to clone the Scaler homepage...',
    });
    input.attach();
    screen.redrawInput();

    while (true) {
      const line = await input.prompt();
      if (line == null) break;
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (trimmed === 'exit' || trimmed === 'quit') break;

      this.logger.userEcho(trimmed);
      input.setBusy(true);
      try {
        await this.agent.run(this.history, trimmed);
      } catch (e) {
        this.logger.error(`Agent crashed: ${e.message}`);
      } finally {
        input.setBusy(false);
      }
    }

    input.detach();
    screen.stop();
    process.stdout.write('Bye.\n');
  }
}

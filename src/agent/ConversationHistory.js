// ConversationHistory.js
// Keeps the running list of messages exchanged with the model. Persists
// across user turns so the agent remembers prior context like "we already
// wrote index.html, now make the hero gradient purple".

export class ConversationHistory {
  constructor(systemPrompt) {
    this.messages = [{ role: 'system', content: systemPrompt }];
  }

  addUser(content) {
    this.messages.push({ role: 'user', content });
  }

  addAssistant(content) {
    this.messages.push({ role: 'assistant', content });
  }

  // Tool results are sent back as a 'user' message so any model accepts them.
  addObservation(content) {
    this.messages.push({
      role: 'user',
      content: JSON.stringify({ step: 'OBSERVE', content }),
    });
  }

  all() {
    return this.messages;
  }
}

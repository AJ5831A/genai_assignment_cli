// OpenAIClient.js
// Concrete LLMClient backed by the official openai SDK. Drains the
// VisionInbox each call and, if any screenshot URLs are pending, rewrites
// the most recent user message into a multimodal content array so the model
// can see the images. No retry/backoff in here — kept simple on purpose.

import OpenAI from 'openai';
import { LLMClient } from './LLMClient.js';

export class OpenAIClient extends LLMClient {
  constructor({ apiKey, model, visionInbox }) {
    super();
    this.client = new OpenAI({ apiKey });
    this.model = model;
    this.visionInbox = visionInbox;
  }

  async complete(messages) {
    const images = this.visionInbox ? this.visionInbox.drain() : [];
    const finalMessages = images.length > 0
      ? attachImagesToLastUser(messages, images)
      : messages;

    const response = await this.client.chat.completions.create({
      model: this.model,
      messages: finalMessages,
      response_format: { type: 'json_object' },
    });
    return response.choices[0].message.content;
  }
}

function attachImagesToLastUser(messages, urls) {
  const out = messages.slice();
  for (let i = out.length - 1; i >= 0; i--) {
    if (out[i].role === 'user') {
      const original = out[i].content;
      const textPart = typeof original === 'string'
        ? original
        : JSON.stringify(original);
      out[i] = {
        role: 'user',
        content: [
          { type: 'text', text: textPart },
          ...urls.map((u) => ({ type: 'image_url', image_url: { url: u } })),
        ],
      };
      break;
    }
  }
  return out;
}

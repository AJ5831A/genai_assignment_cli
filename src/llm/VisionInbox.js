// VisionInbox.js
// One-shot mailbox that buffers screenshot URLs produced by FetchScreenshotTool
// during a turn. The OpenAIClient drains it on the next .complete() call and
// attaches the images as vision inputs on the latest user message.

export class VisionInbox {
  constructor() {
    this.urls = [];
  }

  push(url) {
    this.urls.push(url);
  }

  drain() {
    const out = this.urls;
    this.urls = [];
    return out;
  }
}

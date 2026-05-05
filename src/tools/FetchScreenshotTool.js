// FetchScreenshotTool.js
// Captures a screenshot of a URL and stages it for the next LLM turn as a
// vision input. We download the PNG ourselves and encode as a data URL so
// OpenAI never has to fetch the third-party host (which often times out on
// heavy pages). On failure we return a soft error string instead of throwing,
// so the agent loop can continue without the screenshot.

import axios from 'axios';
import { Tool } from './Tool.js';

const PROVIDERS = [
  (url) => `https://image.thum.io/get/width/1024/png/${url}`,
  (url) => `https://api.microlink.io/?url=${encodeURIComponent(url)}&screenshot=true&meta=false&embed=screenshot.url`,
];

export class FetchScreenshotTool extends Tool {
  constructor({ visionInbox }) {
    super(
      'fetchScreenshot',
      'Capture a screenshot of a URL and attach it as a visual reference for the next reasoning step. Use this BEFORE writing any HTML so you can match colors, spacing, and layout. Args: the URL string.'
    );
    this.visionInbox = visionInbox;
  }

  async run(args) {
    const url = String(args).trim();

    for (const build of PROVIDERS) {
      const shotUrl = build(url);
      try {
        const { data, headers } = await axios.get(shotUrl, {
          responseType: 'arraybuffer',
          timeout: 25_000,
          headers: { 'User-Agent': 'scaler-cloner-agent/1.0' },
          maxRedirects: 5,
          validateStatus: (s) => s >= 200 && s < 400,
        });
        const buf = Buffer.from(data);
        if (buf.length < 1024) continue; // suspiciously small, try next provider
        const mime = (headers['content-type'] || 'image/png').split(';')[0].trim();
        const dataUrl = `data:${mime};base64,${buf.toString('base64')}`;
        this.visionInbox.push(dataUrl);
        return `Screenshot captured (${buf.length} bytes, ${mime}). It is attached to your next reasoning step. Study layout, colors, spacing, button shapes, hero background, and footer columns before writing files.`;
      } catch {
        // try next provider
      }
    }

    return 'Screenshot capture failed (both providers timed out or errored). Proceed using only the fetchRendered output. Make conservative styling guesses based on copy and structure.';
  }
}

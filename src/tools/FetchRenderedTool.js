// FetchRenderedTool.js
// Fetches a URL through r.jina.ai, which runs a real headless browser and
// returns the rendered DOM as Markdown-ish text. This handles SPAs like
// scaler.com that ship near-empty HTML and hydrate client-side. Truncated
// so the model isn't drowned in tokens.

import axios from 'axios';
import { Tool } from './Tool.js';

const MAX_CHARS = 18000;

export class FetchRenderedTool extends Tool {
  constructor() {
    super(
      'fetchRendered',
      'Fetch a URL after JS-rendering and return clean text/structure (headings, links, copy). Use this BEFORE writing any HTML so you mirror the real page. Args: the URL string.'
    );
  }

  async run(args) {
    const url = String(args).trim();
    const target = `https://r.jina.ai/${url}`;
    const { data } = await axios.get(target, {
      responseType: 'text',
      timeout: 30_000,
      headers: { 'User-Agent': 'scaler-cloner-agent/1.0' },
    });
    const text = typeof data === 'string' ? data : JSON.stringify(data);
    return text.length > MAX_CHARS
      ? text.slice(0, MAX_CHARS) + `\n...[truncated, original ${text.length} chars]`
      : text;
  }
}

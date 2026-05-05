// Config.js
// Single place that reads environment variables and exposes them as a plain
// object. Keeping this isolated means the rest of the code never reads
// process.env directly.

import 'dotenv/config';

export class Config {
  constructor(env = process.env) {
    if (!env.OPENAI_API_KEY) {
      throw new Error(
        'OPENAI_API_KEY is missing. Copy .env.example to .env and add your key.'
      );
    }
    this.openaiApiKey = env.OPENAI_API_KEY;
    this.model = env.MODEL || 'gpt-5';
    this.outputDir = env.OUTPUT_DIR || './output';
    this.maxIterations = parseInt(env.MAX_ITERATIONS || '30', 10);
  }
}

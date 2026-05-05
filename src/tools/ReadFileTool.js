// ReadFileTool.js
// Reads a file from the output directory so the agent can revise its own
// work across follow-up turns ("make the hero gradient purple").

import fs from 'node:fs/promises';
import path from 'node:path';
import { Tool } from './Tool.js';

export class ReadFileTool extends Tool {
  constructor(outputDir) {
    super(
      'readFile',
      'Read an existing file. Args: relative path string, e.g. "index.html".'
    );
    this.outputDir = path.resolve(outputDir);
  }

  async run(args) {
    const relPath = String(args).trim();
    const absPath = path.resolve(this.outputDir, relPath);
    if (!absPath.startsWith(this.outputDir)) {
      throw new Error(`Refusing to read outside output directory: ${relPath}`);
    }
    return await fs.readFile(absPath, 'utf8');
  }
}

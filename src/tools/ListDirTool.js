// ListDirTool.js
// Lists files in a directory inside the output dir so the agent can confirm
// what it has already written before deciding the next step.

import fs from 'node:fs/promises';
import path from 'node:path';
import { Tool } from './Tool.js';

export class ListDirTool extends Tool {
  constructor(outputDir) {
    super(
      'listDir',
      'List files in a directory. Args: relative path string (use "." for the output root).'
    );
    this.outputDir = path.resolve(outputDir);
  }

  async run(args) {
    const relPath = String(args || '.').trim();
    const absPath = path.resolve(this.outputDir, relPath);
    if (!absPath.startsWith(this.outputDir)) {
      throw new Error(`Refusing to list outside output directory: ${relPath}`);
    }
    const entries = await fs.readdir(absPath, { withFileTypes: true });
    if (entries.length === 0) return '(empty)';
    return entries.map((e) => (e.isDirectory() ? `${e.name}/` : e.name)).join('\n');
  }
}

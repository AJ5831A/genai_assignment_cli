// MakeDirTool.js
// Creates a directory inside the output directory. Recursive, so calling it
// on an existing path is a no-op rather than an error.

import fs from 'node:fs/promises';
import path from 'node:path';
import { Tool } from './Tool.js';

export class MakeDirTool extends Tool {
  constructor(outputDir) {
    super(
      'mkdir',
      'Create a directory (recursive). Args: relative path string, e.g. "assets".'
    );
    this.outputDir = path.resolve(outputDir);
  }

  async run(args) {
    const relPath = String(args).trim();
    const absPath = path.resolve(this.outputDir, relPath);
    if (!absPath.startsWith(this.outputDir)) {
      throw new Error(`Refusing to mkdir outside output directory: ${relPath}`);
    }
    await fs.mkdir(absPath, { recursive: true });
    return `Directory ready: ${relPath}`;
  }
}

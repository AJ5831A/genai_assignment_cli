// WriteFileTool.js
// Writes a file inside the configured output directory. Sandbox: any path the
// agent gives is resolved relative to outputDir and we refuse to write
// anywhere that escapes it. This stops the agent from accidentally clobbering
// files outside the project.

import fs from 'node:fs/promises';
import path from 'node:path';
import { Tool } from './Tool.js';

export class WriteFileTool extends Tool {
  constructor(outputDir) {
    super(
      'writeFile',
      'Write a file. Args: JSON string {"path":"index.html","content":"<!doctype html>..."}. Path is relative to the output directory.'
    );
    this.outputDir = path.resolve(outputDir);
  }

  async run(args) {
    const { path: relPath, content } = parseArgs(args);
    const absPath = path.resolve(this.outputDir, relPath);
    if (!absPath.startsWith(this.outputDir)) {
      throw new Error(`Refusing to write outside output directory: ${relPath}`);
    }
    await fs.mkdir(path.dirname(absPath), { recursive: true });
    await fs.writeFile(absPath, content, 'utf8');
    return `Wrote ${content.length} chars to ${relPath}`;
  }
}

function parseArgs(args) {
  if (typeof args === 'string') {
    try {
      return JSON.parse(args);
    } catch {
      throw new Error(
        'writeFile expects JSON string like {"path":"...","content":"..."}'
      );
    }
  }
  return args;
}

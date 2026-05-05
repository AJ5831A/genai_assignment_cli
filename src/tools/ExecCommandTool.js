// ExecCommandTool.js
// Runs a shell command, but only if the first token is on a small allowlist.
// We do not let the agent run arbitrary shell — this is meant for things like
// `mkdir`, `ls`, and `open index.html` during the demo.

import { exec } from 'node:child_process';
import { Tool } from './Tool.js';

const ALLOWED = new Set(['mkdir', 'ls', 'open', 'echo', 'pwd', 'cat']);

export class ExecCommandTool extends Tool {
  constructor() {
    super(
      'executeCommand',
      `Run a shell command. Args: the command string. Only these commands are allowed: ${Array.from(ALLOWED).join(', ')}.`
    );
  }

  async run(args) {
    const cmd = String(args).trim();
    const head = cmd.split(/\s+/)[0];
    if (!ALLOWED.has(head)) {
      throw new Error(
        `Command '${head}' is not on the allowlist. Allowed: ${Array.from(ALLOWED).join(', ')}.`
      );
    }
    return new Promise((resolve, reject) => {
      exec(cmd, { timeout: 10_000 }, (err, stdout, stderr) => {
        if (err) return reject(new Error(stderr || err.message));
        resolve(stdout.trim() || '(no output)');
      });
    });
  }
}

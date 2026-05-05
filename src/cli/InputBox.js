// InputBox.js
// Bottom-of-screen rounded input box with three behaviors:
//   1. Idle: dim placeholder, blinking cursor, accepts typing.
//   2. Busy: pulsing orange spinner with a rotating verb and elapsed seconds,
//      Claude-Code style. Ignores keystrokes while busy.
//   3. Submit: returns the typed line via a Promise from prompt().
// Includes an escape-sequence parser so arrow keys / mouse-wheel scroll
// codes don't leak into the buffer as "[B" garbage. Up/Down browse history.

const ESC = '\x1b[';
const RESET = '\x1b[0m';
const DIM = '\x1b[2m';
const CYAN = '\x1b[36m';
const BOLD = '\x1b[1m';

// 256-color orange palette, lightest to darkest, looped for pulsing.
const ORANGE_PULSE = ['\x1b[38;5;208m', '\x1b[38;5;214m', '\x1b[38;5;220m', '\x1b[38;5;214m'];
const SPINNER = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
const VERBS = [
  'Pondering', 'Plotting', 'Sketching', 'Hammering', 'Wrangling',
  'Polishing', 'Cogitating', 'Tinkering', 'Conjuring', 'Stitching',
  'Untangling', 'Brewing', 'Whittling', 'Forging', 'Calibrating',
  'Daydreaming', 'Scheming', 'Rummaging', 'Surveying', 'Reasoning',
];

export class InputBox {
  constructor({ screen, placeholder = 'Send a message...' }) {
    this.screen = screen;
    this.placeholder = placeholder;
    this.buffer = '';
    this.history = [];
    this.historyIdx = -1;
    this.busy = false;
    this.busyStart = 0;
    this.spinIdx = 0;
    this.pulseIdx = 0;
    this.verb = VERBS[0];
    this.spinnerTimer = null;
    this.verbTimer = null;
    this.resolvers = [];
    this._onData = (chunk) => this._handleInput(chunk);

    this.screen.setInputRenderer(() => this.render());
  }

  attach() {
    if (process.stdin.isTTY) process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', this._onData);
  }

  detach() {
    process.stdin.removeListener('data', this._onData);
    if (process.stdin.isTTY) process.stdin.setRawMode(false);
    process.stdin.pause();
    this._stopAnimation();
  }

  setBusy(on) {
    if (on) {
      this.busy = true;
      this.busyStart = Date.now();
      this.spinIdx = 0;
      this.pulseIdx = 0;
      this.verb = VERBS[Math.floor(Math.random() * VERBS.length)];
      this.spinnerTimer = setInterval(() => {
        this.spinIdx = (this.spinIdx + 1) % SPINNER.length;
        this.pulseIdx = (this.pulseIdx + 1) % ORANGE_PULSE.length;
        this.render();
      }, 90);
      this.verbTimer = setInterval(() => {
        this.verb = VERBS[Math.floor(Math.random() * VERBS.length)];
      }, 2200);
    } else {
      this.busy = false;
      this._stopAnimation();
    }
    this.render();
  }

  _stopAnimation() {
    if (this.spinnerTimer) { clearInterval(this.spinnerTimer); this.spinnerTimer = null; }
    if (this.verbTimer) { clearInterval(this.verbTimer); this.verbTimer = null; }
  }

  prompt() {
    return new Promise((resolve) => {
      this.resolvers.push(resolve);
      this.render();
    });
  }

  render() {
    const out = process.stdout;
    const cols = out.columns || 80;
    const rows = out.rows || 24;
    const width = Math.max(20, cols - 2);
    const startRow = rows - 2;
    const inputRow = rows - 1;
    const bottomRow = rows;

    const top = '╭' + '─'.repeat(width - 2) + '╮';
    const bot = '╰' + '─'.repeat(width - 2) + '╯';

    out.write(`${ESC}s`);

    out.write(`${ESC}${startRow};1H${ESC}2K`);
    const borderColor = this.busy ? ORANGE_PULSE[this.pulseIdx] : CYAN;
    out.write(`${borderColor}${top}${RESET}`);

    out.write(`${ESC}${inputRow};1H${ESC}2K`);
    let middle;
    if (this.busy) {
      const elapsed = Math.floor((Date.now() - this.busyStart) / 1000);
      const orange = ORANGE_PULSE[this.pulseIdx];
      const spin = SPINNER[this.spinIdx];
      middle = `${borderColor}│${RESET} ${orange}${spin} ${this.verb}…${RESET} ${DIM}(${elapsed}s — esc to interrupt is not wired; please wait)${RESET}`;
    } else if (this.buffer.length === 0) {
      middle = `${borderColor}│${RESET} ${BOLD}›${RESET} ${DIM}${this.placeholder}${RESET}`;
    } else {
      const visible = this.buffer.length > width - 6 ? this.buffer.slice(-(width - 6)) : this.buffer;
      middle = `${borderColor}│${RESET} ${BOLD}›${RESET} ${visible}`;
    }
    const padTarget = width - 1;
    const visibleLen = stripAnsiLength(middle);
    if (visibleLen < padTarget) middle += ' '.repeat(padTarget - visibleLen);
    middle += `${borderColor}│${RESET}`;
    out.write(middle);

    out.write(`${ESC}${bottomRow};1H${ESC}2K`);
    out.write(`${borderColor}${bot}${RESET}`);

    if (!this.busy) {
      const cursorCol = this.buffer.length === 0 ? 5 : 5 + Math.min(this.buffer.length, width - 6);
      out.write(`${ESC}${inputRow};${cursorCol}H`);
      out.write(`${ESC}?25h`);
    } else {
      out.write(`${ESC}?25l`);
      out.write(`${ESC}u`);
    }
  }

  _handleInput(chunk) {
    if (this.busy) return;

    let i = 0;
    while (i < chunk.length) {
      const ch = chunk[i];
      const code = ch.charCodeAt(0);

      // Escape sequence: \x1b [ ... final byte. Eat the whole thing.
      if (ch === '\x1b') {
        if (chunk[i + 1] === '[') {
          let j = i + 2;
          while (j < chunk.length && !/[A-Za-z~]/.test(chunk[j])) j++;
          const seq = chunk.slice(i, j + 1);
          this._handleCsi(seq);
          i = j + 1;
          continue;
        }
        // Lone ESC or other: skip just this byte.
        i++;
        continue;
      }

      if (ch === '\r' || ch === '\n') {
        const line = this.buffer;
        if (line.length > 0) {
          this.history.push(line);
          if (this.history.length > 100) this.history.shift();
        }
        this.historyIdx = -1;
        this.buffer = '';
        const resolver = this.resolvers.shift();
        if (resolver) resolver(line);
        this.render();
        i++;
        continue;
      }

      if (code === 3) { // Ctrl-C
        this.screen.stop();
        process.exit(0);
      }

      if (code === 4) { // Ctrl-D
        const resolver = this.resolvers.shift();
        if (resolver) resolver(null);
        i++;
        continue;
      }

      if (code === 127 || code === 8) {
        if (this.buffer.length > 0) this.buffer = this.buffer.slice(0, -1);
        i++;
        continue;
      }

      if (code < 32) { i++; continue; }

      this.buffer += ch;
      i++;
    }
    this.render();
  }

  _handleCsi(seq) {
    // seq looks like "\x1b[A", "\x1b[B", "\x1b[1;2D", "\x1b[5~", etc.
    const final = seq[seq.length - 1];
    if (final === 'A') { // Up — older history
      if (this.history.length === 0) return;
      if (this.historyIdx === -1) this.historyIdx = this.history.length - 1;
      else if (this.historyIdx > 0) this.historyIdx--;
      this.buffer = this.history[this.historyIdx] || '';
      return;
    }
    if (final === 'B') { // Down — newer history
      if (this.historyIdx === -1) return;
      if (this.historyIdx < this.history.length - 1) {
        this.historyIdx++;
        this.buffer = this.history[this.historyIdx] || '';
      } else {
        this.historyIdx = -1;
        this.buffer = '';
      }
      return;
    }
    // Left/Right/Home/End/Page/etc — ignored. Mouse-wheel scroll codes hit
    // here too and get silently dropped instead of leaking as "[B".
  }
}

function stripAnsiLength(s) {
  return s.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/\x1b\[[0-9;]*m/g, '').length;
}

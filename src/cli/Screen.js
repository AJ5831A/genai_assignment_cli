// Screen.js
// Owns the terminal as a full-screen TUI: alt screen buffer, scroll region,
// banner, and a ring buffer of recent lines that gets replayed on resize so
// the layout doesn't disintegrate. Everything that prints anywhere goes
// through here so the input box at the bottom stays untouched.

const ESC = '\x1b[';
const ALT_ON = '\x1b[?1049h';
const ALT_OFF = '\x1b[?1049l';
const HIDE_CURSOR = '\x1b[?25l';
const SHOW_CURSOR = '\x1b[?25h';
const CLEAR = '\x1b[2J';
const HOME = '\x1b[H';
const RESET = '\x1b[0m';

const BANNER_LINES = [
  '  ███████ ████████ ██████   █████  ██  ██████  ██   ██ ████████   ███████ ██████   ██████  ███    ███   ██████  ██ ██       █████  ███    ██ ██ ',
  '  ██         ██    ██   ██ ██   ██ ██ ██       ██   ██    ██      ██      ██   ██ ██    ██ ████  ████   ██   ██ ██ ██      ██   ██ ████   ██ ██ ',
  '  ███████    ██    ██████  ███████ ██ ██   ███ ███████    ██      █████   ██████  ██    ██ ██ ████ ██   ██████  ██ ██      ███████ ██ ██  ██ ██ ',
  '       ██    ██    ██   ██ ██   ██ ██ ██    ██ ██   ██    ██      ██      ██   ██ ██    ██ ██  ██  ██   ██      ██ ██      ██   ██ ██  ██ ██ ██ ',
  '  ███████    ██    ██   ██ ██   ██ ██  ██████  ██   ██    ██      ██      ██   ██  ██████  ██      ██   ██      ██ ███████ ██   ██ ██   ████ ██ ',
];

const BANNER_SMALL = [
  '  ╔═════════════════════════════════════╗',
  '  ║   STRAIGHT  FROM  PILANI            ║',
  '  ╚═════════════════════════════════════╝',
];

const COLORS = ['\x1b[35m', '\x1b[95m', '\x1b[36m', '\x1b[96m', '\x1b[94m'];

const RING_SIZE = 400;

export class Screen {
  constructor({ inputHeight = 3 } = {}) {
    this.out = process.stdout;
    this.inputHeight = inputHeight;
    this.renderInput = null;
    this.ring = [];
    this._resizeHandler = () => this._handleResize();
  }

  start() {
    this.out.write(ALT_ON + HIDE_CURSOR + CLEAR + HOME);
    this._applyScrollRegion();
    process.stdout.on('resize', this._resizeHandler);
    process.on('exit', () => this.stop());
    process.on('SIGINT', () => {
      this.stop();
      process.exit(0);
    });
  }

  stop() {
    this.out.write(`${ESC}r`);
    this.out.write(SHOW_CURSOR + ALT_OFF + RESET);
    process.stdout.removeListener('resize', this._resizeHandler);
  }

  // Print one line into the scroll region above the input box. Auto-scrolls.
  print(text = '') {
    this._appendRing(text);
    const { rows } = this._size();
    const scrollBottom = rows - this.inputHeight;
    this.out.write(`${ESC}${scrollBottom};1H`);
    this.out.write(text + '\n');
    this.redrawInput();
  }

  setInputRenderer(fn) {
    this.renderInput = fn;
  }

  redrawInput() {
    if (this.renderInput) this.renderInput();
  }

  banner() {
    const { cols } = this._size();
    const wide = BANNER_LINES[0].length;
    const lines = cols >= wide ? BANNER_LINES : BANNER_SMALL;
    this.print('');
    lines.forEach((line, i) => {
      const color = COLORS[i % COLORS.length];
      this.print(color + line + RESET);
    });
    this.print('');
    this.print('  \x1b[1m\x1b[33m✦ Scaler Cloner Agent\x1b[0m  \x1b[2m— straight from Pilani\x1b[0m');
    this.print('  \x1b[2mTry: clone the scaler academy homepage into ./output\x1b[0m');
    this.print('  \x1b[2mType "exit" to quit. Ctrl-C also works.\x1b[0m');
    this.print('');
  }

  _appendRing(line) {
    this.ring.push(line);
    if (this.ring.length > RING_SIZE) this.ring.splice(0, this.ring.length - RING_SIZE);
  }

  _applyScrollRegion() {
    const { rows } = this._size();
    const scrollBottom = rows - this.inputHeight;
    this.out.write(`${ESC}1;${scrollBottom}r`);
    this.out.write(`${ESC}${scrollBottom};1H`);
  }

  _handleResize() {
    this.out.write(CLEAR + HOME);
    this._applyScrollRegion();
    const { rows } = this._size();
    const visibleSlots = rows - this.inputHeight - 1;
    const replay = this.ring.slice(-visibleSlots);
    const scrollBottom = rows - this.inputHeight;
    for (const line of replay) {
      this.out.write(`${ESC}${scrollBottom};1H`);
      this.out.write(line + '\n');
    }
    this.redrawInput();
  }

  _size() {
    return {
      cols: this.out.columns || 80,
      rows: this.out.rows || 24,
    };
  }
}

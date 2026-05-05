// StepLogger.js
// Pretty-prints each step of the agent loop. When attached to a Screen, all
// output goes into the screen's scroll region so the input box at the bottom
// stays untouched. Without a Screen attached, falls back to console.log so
// tests / quick scripts still work.

const C = {
  reset: '\x1b[0m',
  dim: '\x1b[2m',
  bold: '\x1b[1m',
  cyan: '\x1b[36m',
  yellow: '\x1b[33m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  magenta: '\x1b[35m',
  blue: '\x1b[34m',
  gray: '\x1b[90m',
};

export class StepLogger {
  constructor() {
    this.screen = null;
  }

  attach(screen) {
    this.screen = screen;
  }

  _emit(line) {
    if (this.screen) this.screen.print(line);
    else console.log(line);
  }

  banner(text) {
    this._emit(`\n${C.bold}${C.blue}${text}${C.reset}`);
  }

  info(text) {
    this._emit(`${C.dim}${text}${C.reset}`);
  }

  userEcho(text) {
    this._emit(`${C.gray}you ›${C.reset} ${text}`);
  }

  step(parsed) {
    switch (parsed.step) {
      case 'START':
        this._emit(`${C.cyan}▶ START${C.reset} ${parsed.content || ''}`);
        break;
      case 'THINK':
        this._emit(`${C.yellow}🧠 THINK${C.reset} ${parsed.content || ''}`);
        break;
      case 'TOOL':
        this._emit(
          `${C.magenta}🔧 TOOL${C.reset} ${parsed.tool_name} ${C.dim}${shorten(parsed.tool_args)}${C.reset}`
        );
        break;
      case 'OBSERVE':
        this._emit(`${C.green}✓ OBSERVE${C.reset} ${C.dim}${shorten(parsed.content)}${C.reset}`);
        break;
      case 'OUTPUT':
        this._emit(`${C.bold}${C.green}✅ OUTPUT${C.reset} ${parsed.content || ''}`);
        break;
      default:
        this._emit(`${C.dim}? ${JSON.stringify(parsed)}${C.reset}`);
    }
  }

  error(text) {
    this._emit(`${C.red}✗ ${text}${C.reset}`);
  }
}

function shorten(value) {
  if (value == null) return '';
  const s = typeof value === 'string' ? value : JSON.stringify(value);
  return s.length > 140 ? s.slice(0, 140) + '…' : s;
}

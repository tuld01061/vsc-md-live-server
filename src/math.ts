import type MarkdownIt from 'markdown-it';

// Minimal structural view of markdown-it's inline state and pushed token, so the
// rule stays in plain TS without reaching into markdown-it's internal type paths.
interface MathToken {
  content: string;
  markup: string;
}

interface MathInlineState {
  src: string;
  pos: number;
  posMax: number;
  push(type: string, tag: string, nesting: number): MathToken;
}

const DOLLAR = 0x24;
const BACKSLASH = 0x5c;

function isSpace(code: number): boolean {
  return code === 0x20 || code === 0x09 || code === 0x0a || code === 0x0d;
}

// Inline rule for $…$ (inline) and $$…$$ (display) math delimiters.
// Registers before the `text` rule so `$` is not swallowed as plain text.
// Guards against currency false positives: the opening delimiter must be
// followed by a non-space character, the closing delimiter must be preceded
// by a non-space character, and an inline closing `$` must not be followed
// by a digit (so "costs $5 and $10" stays plain text). Backslash-escaped
// characters are skipped while scanning for the closer.
function mathRule(state: MathInlineState, silent: boolean): boolean {
  const src = state.src;
  if (src.charCodeAt(state.pos) !== DOLLAR) {
    return false;
  }
  const two = src.charCodeAt(state.pos + 1) === DOLLAR;
  const delim = two ? 2 : 1;
  const start = state.pos + delim;
  if (start >= state.posMax) {
    return false;
  }
  // Inline math may not start with whitespace or a digit (currency like
  // "$5" must stay text); display blocks usually begin with a newline ($$\n…).
  if (!two) {
    const after = src.charCodeAt(start);
    if (isSpace(after) || (after >= 0x30 && after <= 0x39)) {
      return false;
    }
  }

  let end = -1;
  let pos = start;
  while (pos < state.posMax) {
    const code = src.charCodeAt(pos);
    if (code === BACKSLASH) {
      pos += 2;
      continue;
    }
    if (code === 0x0a && !two) {
      return false; // inline math does not span lines
    }
    if (code === DOLLAR) {
      if (two) {
        if (src.charCodeAt(pos + 1) === DOLLAR) {
          end = pos;
          break;
        }
      } else {
        const prev = src.charCodeAt(pos - 1);
        const next = src.charCodeAt(pos + 1);
        if (!isSpace(prev) && !(next >= 0x30 && next <= 0x39)) {
          end = pos;
          break;
        }
        return false; // a $ that cannot close must not be crossed over
      }
    }
    pos += 1;
  }
  if (end === -1) {
    return false;
  }

  const content = src.slice(start, end);
  if (!content.trim()) {
    return false;
  }
  if (!silent) {
    const token = state.push(two ? 'math_block' : 'math_inline', 'span', 0);
    token.content = content;
    token.markup = two ? '$$' : '$';
  }
  state.pos = end + delim;
  return true;
}

/**
 * markdown-it plugin that parses `$…$` / `$$…$$` into `math_inline` /
 * `math_block` tokens rendered as escaped-TeX spans. The browser template
 * typesets them with KaTeX (loaded lazily from a CDN), so documents without
 * math pay nothing.
 */
export function mathPlugin(md: MarkdownIt): void {
  md.inline.ruler.before('text', 'math', mathRule as Parameters<MarkdownIt['inline']['ruler']['before']>[2]);

  const wrap = (cls: string) => (tokens: Array<{ content: string }>, idx: number): string =>
    `<span class="md-math ${cls}">${md.utils.escapeHtml(tokens[idx].content)}</span>`;
  md.renderer.rules.math_inline = wrap('md-math-inline');
  md.renderer.rules.math_block = wrap('md-math-block');
}

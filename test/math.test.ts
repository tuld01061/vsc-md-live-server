import { describe, it, expect } from 'vitest';
import MarkdownIt from 'markdown-it';
import { mathPlugin } from '../src/math';

function createRenderer(): MarkdownIt {
  const md = new MarkdownIt({ html: true, linkify: true, typographer: true });
  mathPlugin(md);
  return md;
}

describe('mathPlugin', () => {
  it('renders inline $…$ as an escaped span', () => {
    const html = createRenderer().render('Energy is $E=mc^2$ exactly.');
    expect(html).toContain('<span class="md-math md-math-inline">E=mc^2</span>');
  });

  it('renders display $$…$$ including multiple lines', () => {
    const html = createRenderer().render('$$\n\\sum_{i=1}^n i = \\frac{n(n+1)}{2}\n$$');
    expect(html).toContain('md-math-block');
    expect(html).toContain('\\sum_{i=1}^n i = \\frac{n(n+1)}{2}');
  });

  it('escapes HTML inside math content', () => {
    const html = createRenderer().render('$a<b \\& c>$');
    expect(html).toContain('a&lt;b');
    expect(html).not.toContain('a<b');
  });

  it('leaves currency pairs as plain text', () => {
    const html = createRenderer().render('costs $5 and $10 total');
    expect(html).not.toContain('md-math');
  });

  it('does not reach past a failing delimiter into a code span', () => {
    const html = createRenderer().render('costs $5 and $10，以及 `$x$` 保持原样');
    expect(html).not.toContain('md-math');
    expect(html).toContain('<code>$x$</code>');
  });

  it('does not let inline math span lines', () => {
    const html = createRenderer().render('价格 $5\n还有 $6');
    expect(html).not.toContain('md-math');
  });

  it('requires a closing delimiter', () => {
    const html = createRenderer().render('unclosed $x here');
    expect(html).not.toContain('md-math');
  });

  it('requires non-space after the opening delimiter', () => {
    const html = createRenderer().render('$ not math $');
    expect(html).not.toContain('md-math');
  });

  it('does not touch math inside code spans', () => {
    const html = createRenderer().render('use `$x$` literally');
    expect(html).not.toContain('md-math');
    expect(html).toContain('<code>$x$</code>');
  });

  it('skips backslash-escaped dollars inside math', () => {
    const html = createRenderer().render('$a\\$b$ ok');
    expect(html).toContain('<span class="md-math md-math-inline">a\\$b</span>');
  });

  it('does not emit markup for blank math bodies', () => {
    const html = createRenderer().render('$  $ or $$  $$');
    expect(html).not.toContain('md-math');
  });

  it('renders multiple inline blocks in one paragraph', () => {
    const html = createRenderer().render('compare $x_i$ and $y_i$');
    expect((html.match(/md-math-inline/g) || []).length).toBe(2);
  });
});

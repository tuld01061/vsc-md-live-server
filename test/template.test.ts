import { describe, it, expect } from 'vitest';
import { renderMarkdownPage, renderHtmlPage } from '../src/template';
import type { TreeNode } from '../src/tree';

describe('renderMarkdownPage', () => {
  it('includes sidebar when siteTree is provided', () => {
    const tree: TreeNode[] = [{ name: 'readme.md', path: '/readme.md', type: 'file' }];
    const html = renderMarkdownPage('# Hello', 'Test', tree);
    expect(html).toContain('id="site-menu"');
    expect(html).toContain('__SITE_TREE_UPDATE__');
    expect(html).toContain('/readme.md');
    expect(html).toContain('treeUpdate');
  });

  it('does not include sidebar when siteTree is undefined', () => {
    const html = renderMarkdownPage('# Hello', 'Test');
    expect(html).not.toContain('id="site-menu"');
    expect(html).not.toContain('__SITE_TREE_UPDATE__');
  });

  it('does not include sidebar when siteTree is empty array', () => {
    const html = renderMarkdownPage('# Hello', 'Test', []);
    expect(html).not.toContain('id="site-menu"');
    expect(html).not.toContain('__SITE_TREE_UPDATE__');
  });

  it('renders the header bar, branding, and theme selectors with a sidebar', () => {
    const tree: TreeNode[] = [{ name: 'a.md', path: '/a.md', type: 'file' }];
    const html = renderMarkdownPage('# Hi', 'a.md', tree, true);
    expect(html).toContain('id="app-header"');
    expect(html).toContain('Md Live Server');
    expect(html).toContain('id="content-theme-select"');
    expect(html).toContain('id="code-theme-select"');
    expect(html).toContain('data-mode-toggle');
    expect(html).toContain('id="print-btn"');
  });

  it('forces theme colors to render when printing to PDF', () => {
    const html = renderMarkdownPage('# Hi', 'a.md');
    expect(html).toContain('print-color-adjust: exact');
    expect(html).toContain('background: var(--bg) !important');
  });

  it('fits Mermaid diagrams within a single page when printing', () => {
    const html = renderMarkdownPage('# Hi', 'a.md');
    expect(html).toContain('.mermaid svg { max-width: 100% !important; max-height: 90vh !important');
    expect(html).toContain('.mermaid { break-inside: avoid; page-break-inside: avoid');
  });

  it('includes editor assets when editable', () => {
    const tree: TreeNode[] = [{ name: 'a.md', path: '/a.md', type: 'file' }];
    const html = renderMarkdownPage('# Hi', 'a.md', tree, true);
    expect(html).toContain('id="md-editor"');
    expect(html).toContain('id="edit-btn"');
    expect(html).toContain('__mdls__/save');
  });

  it('omits editor assets when not editable', () => {
    const tree: TreeNode[] = [{ name: 'a.md', path: '/a.md', type: 'file' }];
    const html = renderMarkdownPage('# Hi', 'a.md', tree, false);
    expect(html).not.toContain('id="md-editor"');
    expect(html).not.toContain('id="edit-btn"');
  });

  it('connects the live-reload socket to the serving host, not hardcoded localhost', () => {
    const tree: TreeNode[] = [{ name: 'a.md', path: '/a.md', type: 'file' }];
    const html = renderMarkdownPage('# Hi', 'a.md', tree, true);
    expect(html).not.toContain('ws://127.0.0.1');
    expect(html).toContain('location.host');
  });

  it('renders distinct folder and file icons in the sidebar tree', () => {
    const tree: TreeNode[] = [{ name: 'a.md', path: '/a.md', type: 'file' }];
    const html = renderMarkdownPage('# Hi', 'a.md', tree, true);
    expect(html).toContain('FOLDER_ICON');
    expect(html).toContain('folder-icon');
  });

  it('uses the Md Live Server logo artwork in the sidebar brand', () => {
    const tree: TreeNode[] = [{ name: 'a.md', path: '/a.md', type: 'file' }];
    const html = renderMarkdownPage('# Hi', 'a.md', tree, true);
    expect(html).toContain('M82 88V40h14v36h20v12H82z');
  });

  it('includes the Mermaid fullscreen modal viewer', () => {
    const tree: TreeNode[] = [{ name: 'a.md', path: '/a.md', type: 'file' }];
    const html = renderMarkdownPage('# Hi', 'a.md', tree, true);
    expect(html).toContain('openMermaidModal');
    expect(html).toContain('mermaid-fullscreen-btn');
  });

  it('includes the document outline panel by default', () => {
    const html = renderMarkdownPage('# Hello', 'Test');
    expect(html).toContain('id="doc-toc"');
    expect(html).toContain('id="toc-toggle"');
    expect(html).toContain('__MDLS_TOC_REBUILD__');
    expect(html).toContain('On this page');
    expect(html).toContain('const LEVELS = 6');
  });

  it('omits the outline panel when toc is disabled', () => {
    const html = renderMarkdownPage('# Hello', 'Test', undefined, false, { enabled: false, levels: 6 });
    expect(html).not.toContain('id="doc-toc"');
    expect(html).not.toContain('id="toc-toggle"');
    expect(html).not.toContain('__MDLS_TOC_REBUILD__');
  });

  it('injects the configured heading levels and clamps invalid values', () => {
    expect(renderMarkdownPage('# Hi', 'a.md', undefined, false, { enabled: true, levels: 3 })).toContain('const LEVELS = 3');
    expect(renderMarkdownPage('# Hi', 'a.md', undefined, false, { enabled: true, levels: 9 })).toContain('const LEVELS = 6');
    expect(renderMarkdownPage('# Hi', 'a.md', undefined, false, { enabled: true, levels: 0 })).toContain('const LEVELS = 1');
  });

  it('rebuilds the outline after live markdown updates', () => {
    const html = renderMarkdownPage('# Hi', 'a.md');
    expect(html).toContain('window.__MDLS_TOC_REBUILD__?.()');
  });

  it('embeds the brand favicon for browser tabs', () => {
    const html = renderMarkdownPage('# Hi', 'a.md');
    expect(html).toContain('<link rel="icon" type="image/svg+xml"');
    expect(html).toContain(encodeURIComponent('viewBox="0 0 128 128"').slice(0, 20));
  });
});

describe('renderHtmlPage', () => {
  it('includes sidebar script when tree is provided', () => {
    const tree: TreeNode[] = [{ name: 'readme.md', path: '/readme.md', type: 'file' }];
    const html = renderHtmlPage('<html><body><h1>Test</h1></body></html>', tree);
    expect(html).toContain('__SITE_TREE_UPDATE__');
    expect(html).toContain('id="site-menu"');
  });

  it('does not include sidebar when tree is undefined', () => {
    const html = renderHtmlPage('<html><body><h1>Test</h1></body></html>');
    expect(html).not.toContain('id="site-menu"');
  });

  it('connects the live-reload socket to the serving host, not hardcoded localhost', () => {
    const html = renderHtmlPage('<html><body><h1>Test</h1></body></html>');
    expect(html).not.toContain('ws://127.0.0.1');
    expect(html).toContain('location.host');
  });

  it('injects the favicon into pages without their own icon', () => {
    const html = renderHtmlPage('<!doctype html><html><head><title>t</title></head><body>x</body></html>');
    expect(html).toContain('<link rel="icon" type="image/svg+xml"');
  });

  it('keeps a page-owned favicon untouched', () => {
    const html = renderHtmlPage('<html><head><link rel="icon" href="custom.ico"></head><body>x</body></html>');
    expect(html).toContain('custom.ico');
    expect(html).not.toContain('image/svg+xml');
  });
});

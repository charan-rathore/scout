import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Markdown } from '../src/app/Markdown.js';

describe('brief source links', () => {
  it('renders angle-delimited export links and ordinary links as safe anchors', () => {
    const html = renderToStaticMarkup(createElement(Markdown, { source: '[Source](<https://example.com/a_(b)?q=x>) and [Other](https://example.org/x)' }));
    expect(html).toContain('href="https://example.com/a_(b)?q=x"');
    expect(html).toContain('href="https://example.org/x"');
    expect(html.match(/<a /g)).toHaveLength(2);
  });
  it('does not turn unsafe schemes or source markup into executable content', () => {
    const html = renderToStaticMarkup(createElement(Markdown, { source: '[bad](<javascript:alert(1)>) <img src=x onerror=alert(1)> [bad](data:text/html,x)' }));
    expect(html).not.toContain('<a ');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
  });
});

import { describe, expect, it } from 'vitest';

import { toPlainText } from './text';

describe('toPlainText', () => {
  it('keeps only the summary of a VnExpress description', () => {
    const description =
      '<a href="https://vnexpress.net/bai-viet-5156673.html"><img src="https://vcdn1-vnexpress.vnecdn.net/a.gif?w=1200&h=0"></a></br>Va chạm giữa ba xe trong hầm khiến hai người tử vong.';
    expect(toPlainText(description)).toBe('Va chạm giữa ba xe trong hầm khiến hai người tử vong.');
  });

  it('puts a space where block tags stood so words do not run together', () => {
    expect(toPlainText('<p>Giá xe</p><p>giảm mạnh</p>')).toBe('Giá xe giảm mạnh');
    expect(toPlainText('Dòng một<br/>dòng hai')).toBe('Dòng một dòng hai');
  });

  it('decodes named and numeric entities', () => {
    expect(toPlainText('Xe &amp; đời sống')).toBe('Xe & đời sống');
    expect(toPlainText('&quot;Siêu phẩm&quot; &#39;mới&#39;')).toBe('"Siêu phẩm" \'mới\'');
    expect(toPlainText('Ra mắt &#x1F600; hôm nay')).toBe('Ra mắt 😀 hôm nay');
    expect(toPlainText('Gi&#225; xe')).toBe('Giá xe');
    expect(toPlainText('A&nbsp;&nbsp;B &ndash; C')).toBe('A B – C');
  });

  it('decodes once, so escaped markup stays text', () => {
    expect(toPlainText('&lt;b&gt;đậm&lt;/b&gt;')).toBe('<b>đậm</b>');
    expect(toPlainText('&amp;lt;')).toBe('&lt;');
  });

  it('leaves unknown or impossible entities as written', () => {
    expect(toPlainText('A &unknown; B')).toBe('A &unknown; B');
    expect(toPlainText('A &#xD800; B &#1114112; C')).toBe('A &#xD800; B &#1114112; C');
  });

  it('leaves a lone angle bracket in plain text alone', () => {
    expect(toPlainText('Giá 1 < 2 tỷ đồng')).toBe('Giá 1 < 2 tỷ đồng');
  });

  it('drops comments, scripts and styles', () => {
    expect(toPlainText('A<!-- quảng cáo -->B')).toBe('A B');
    expect(toPlainText('<script>track("x")</script>Tin<style>p{}</style> mới')).toBe('Tin mới');
  });

  it('collapses whitespace and returns null when no text is left', () => {
    expect(toPlainText('  Giá\n\t xe  ')).toBe('Giá xe');
    expect(toPlainText('<a href="x"><img src="y"></a>')).toBeNull();
    expect(toPlainText('   ')).toBeNull();
    expect(toPlainText('')).toBeNull();
  });
});

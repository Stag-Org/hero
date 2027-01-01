import { htmlToMarkdown } from '../lib/markdown';
test('a loading table does not discard nearby content', () => {
  expect(htmlToMarkdown('<p>Before</p><table></table><p>After</p>')).toBe('Before\n\nAfter');
});
test('paragraphs, breaks and literal pipes stay within their cell', () => {
  expect(
    htmlToMarkdown(
      '<table><tr><th>A</th><th>B</th></tr><tr><td><p>one</p><p>two</p></td><td>x|y<br>z</td></tr></table>',
    ),
  ).toBe('| A | B |\n| --- | --- |\n| one<br>two | x\\|y<br>z |');
});
test('block card text becomes a single link label', () => {
  expect(htmlToMarkdown('<a href="/p/1"><h3>Title</h3><p>Summary</p></a>')).toBe(
    '[Title Summary](/p/1)',
  );
});
for (const body of ['npm install<br>npm start', '<div>npm install</div><div>npm start</div>'])
  test('code retains line breaks in ' + body, () => {
    expect(htmlToMarkdown('<pre><code>' + body + '</code></pre>')).toBe(
      '```\nnpm install\nnpm start\n```',
    );
  });

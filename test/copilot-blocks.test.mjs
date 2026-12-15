import assert from 'node:assert/strict';
import copilotSearch from '../lib/copilot-search.js';

const { extractBlocksFromHtml } = copilotSearch;
const blocks = extractBlocksFromHtml(
  '<h2>Code sample</h2>' +
  '<p>Run this:\n```js\n  const answer = 42;\n  console.log(answer);\n```\nThen continue.</p>' +
  '<ol><li>First step</li><li>Second step</li></ol>' +
  '<blockquote>A quoted line</blockquote>' +
  '<pre><code class="language-js">function greet() {\n  return "hello";\n}</code></pre>',
);

assert.deepEqual(blocks.map(({ kind }) => kind), [
  'heading', 'paragraph', 'list', 'list', 'quote', 'code',
]);
assert.equal(blocks[0].level, 2);
assert.match(blocks[1].text, /Run this:\n```js\n  const answer = 42;/);
assert.equal(blocks[2].ordered, true);
assert.equal(blocks[3].ordered, true);
assert.equal(blocks[5].language, 'js');
assert.equal(blocks[5].text, 'function greet() {\n  return "hello";\n}');

console.log('Copilot semantic block extraction tests passed');

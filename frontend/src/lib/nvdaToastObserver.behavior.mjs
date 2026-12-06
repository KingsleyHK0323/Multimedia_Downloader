// OpenAI-Codex: exercise the browser-side observer without starting the HTTP fixture.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const read = path => readFileSync(new URL('../../../' + path, import.meta.url), 'utf8');
const source = read('tests/windows-nvda/fixture.mjs');
const observer = source.match(/^function observeApp\(\) \{[\s\S]*?^\}/m)?.[0];
assert.ok(observer, 'Expected the standalone observer injected into the test page');

function labelsFor(children) {
  const region = {
    children,
    get textContent() { return children.map(child => child.textContent).join(''); },
  };
  const video = { addEventListener() {} };
  const labels = [];
  let notify;
  runInNewContext('(' + observer + ')()', {
    document: { querySelector: selector => {
      if (selector === '#panel-video') return video;
      assert.equal(selector, '#app [role="status"][aria-relevant="additions"]');
      return region;
    } },
    MutationObserver: class {
      constructor(callback) { notify = callback; }
      observe(target) { assert.equal(target, region); }
    },
    fetch(url) { labels.push(url); },
  });
  assert.deepEqual(labels, ['/fixture/observation/toast-region']);
  labels.length = 0;
  notify();
  return labels;
}

const en = JSON.parse(read('locales/en.json'));
const cancel = total => en.operation_cancelled.replace('{succeeded}', '0')
  .replace('{failed}', '0').replace('{skipped}', '1').replace('{total}', total);
const done = en.operation_succeeded.replace('{succeeded}', '1').replace('{total}', '1');
const div = textContent => ({ tagName: 'DIV', textContent });
const cases = [
  ['complete notices', [div(done), div(en.stop_requested), div('  ' + cancel(1) + '  ')],
    ['toast-done', 'toast-request', 'toast-cancelled']],
  ['wrong total', [div(cancel(2))], []],
  ['missing total', [div('Stopped: 0 completed, 0 failed, 1 skipped')], []],
  ['split between toasts', [div(cancel(1).slice(0, 8)), div(cancel(1).slice(8))], []],
  ['short stop request', [div('Stop requested.')], []],
  ['unrelated quotation', [div('Log: ' + done)], []],
  ['non-toast element', [{ tagName: 'SPAN', textContent: done }], []],
];
for (const [name, children, expected] of cases) {
  test(name, () => {
    assert.deepEqual(labelsFor(children), expected.map(id => '/fixture/observation/' + id));
  });
}

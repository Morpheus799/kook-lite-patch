'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {parse, repack} = require('../asar.cjs');
const {options} = require('../plan.cjs');
const {editJs} = require('../transform.cjs');
const defaults = require('../options.json');
const source = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const decide = vm.runInNewContext(source('policy.js') + '\ndecide', {URL});

test('all embedded scripts parse without the desktop client', () => {
  for (const file of ['renderer.js','main.js','local-modules.js','update-controls.js','policy.js']) {
    new vm.Script(source(file), {filename:file});
  }
});

test('ad and telemetry rules match specific destinations and methods', () => {
  const host = 'https://www.kookapp.cn/';
  assert.equal(decide('/api/v3/ad/list', 'GET', host, defaults), 'goods');
  assert.equal(decide('/api/v3/qos/experience', 'POST', host, defaults), 'qos');
  assert.equal(decide('wss://log-report.volcvideos.com/report', 'GET', host, defaults), 'rtc-web-diagnostics');
  assert.equal(decide('https://ms.xunyou.com/test', 'GET', host, defaults), 'partner');
  assert.equal(decide('/api/v3/qos/experience', 'GET', host, defaults), '');
  assert.equal(decide('/api/v3/chat?next=/api/v3/qos/experience', 'POST', host, defaults), '');
  assert.equal(decide('https://notkookapp.cn/api/v3/ad/list', 'GET', host, defaults), '');
});

test('normal chat, media, authentication and user reports are preserved', () => {
  for (const route of ['/api/v3/message/report','/api/v3/security/exchange','/api/v3/user/join-voice',
    '/api/v2/reports','/api/v2/qos/stream-kit','/api/v3/user/report-activity','wss://nws.kaiheila.cn/']) {
    assert.equal(decide(route, 'POST', 'https://www.kookapp.cn/', defaults), '', route);
  }
});

test('settings allow only known boolean properties', () => {
  const raw = JSON.stringify(defaults);
  assert.equal(options('{"ads":false}', raw).ads, false);
  assert.throws(() => options('{"ads":1}', raw));
  assert.throws(() => options('{"notAnOption":true}', raw));
});

test('ASAR round trip preserves an untouched neighbor and updates offsets', () => {
  const data = {'package.json':JSON.stringify({name:'KOOK',version:'0.0.1',main:'app.js'}),
    'app.js':'const value = 1;', 'tail.txt':'原样保留'};
  const tree = {files:{}};
  const entries = new Map();
  for (const [key, value] of Object.entries(data)) {
    tree.files[key] = {};
    entries.set(key, {node:tree.files[key],bytes:Buffer.from(value)});
  }
  const archive = repack({tree,entries}, new Map([['app.js','const value = 456789;']]));
  const roundtrip = parse(archive);
  assert.equal(roundtrip.text('app.js'), 'const value = 456789;');
  assert.equal(roundtrip.text('tail.txt'), data['tail.txt']);
  assert.throws(() => parse(archive.subarray(0, archive.length - 2)));
});

test('AST rewrite handles renamed chunks and keeps unrelated methods', () => {
  const code = `class Sample {
    writeXlog(payload) { return payload; }
    unrelated() { return 42; }
    writeXlogList(items) { return items; }
    writeXlogCDN() { return 'https://experience.kookapp.com.cn/e.gif'; }
    writeXlogErrorCDN() { return 'http://errorlog.kookapp.com.cn/e.gif'; }
  }`;
  const rewrite = input => editJs(input, 'renamed.js', defaults, new Set(['logger']), {});
  const out = rewrite(code);
  assert.doesNotMatch(out, /\/e\.gif/);
  assert.equal(vm.runInNewContext(out + ';new Sample().unrelated()'),42);
  assert.throws(() => rewrite(code.replace('writeXlogList','unknown')));
});

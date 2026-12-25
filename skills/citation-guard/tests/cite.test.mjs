import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.resolve(HERE, '../scripts/cite.mjs');

function tmp(prefix = 'kg-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function run(args, { kgDir, cwd = process.cwd(), env = {} } = {}) {
  return spawnSync(process.execPath, [SCRIPT, ...args], {
    encoding: 'utf8',
    cwd,
    env: { ...process.env, ...(kgDir ? { KG_DIR: kgDir } : {}), ...env },
  });
}

function ok(args, opts) {
  const r = run(args, opts);
  assert.equal(r.status, 0, `命令应成功: ${args.join(' ')}\nstdout: ${r.stdout}\nstderr: ${r.stderr}`);
  return r;
}

function fail(args, opts) {
  const r = run(args, opts);
  assert.notEqual(r.status, 0, `命令应失败: ${args.join(' ')}\nstdout: ${r.stdout}\nstderr: ${r.stderr}`);
  return r;
}

function receiptOf(stdout) {
  const m = stdout.match(/kgr_[0-9a-f]+/);
  assert.ok(m, `未找到回执: ${stdout}`);
  return m[0];
}

function startServer(extraArgs, env = {}) {
  const child = spawn(process.execPath, [SCRIPT, 'serve', ...extraArgs], {
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const base = new Promise((resolve, reject) => {
    let out = '';
    let err = '';
    const timer = setTimeout(() => reject(new Error(`服务启动超时\n${out}\n${err}`)), 8000);
    child.stdout.on('data', (d) => {
      out += d.toString();
      const m = out.match(/http:\/\/127\.0\.0\.1:(\d+)/);
      if (m) { clearTimeout(timer); resolve(`http://127.0.0.1:${m[1]}`); }
    });
    child.stderr.on('data', (d) => { err += d.toString(); });
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`服务提前退出 ${code}\n${out}\n${err}`)); });
  });
  const stop = async () => {
    if (child.exitCode !== null) return;
    child.kill();
    await new Promise((resolve) => {
      child.once('exit', resolve);
      setTimeout(resolve, 1500);
    });
  };
  return { child, base, stop };
}

function makeStamped() {
  const dir = tmp();
  const kg = path.join(dir, 'kg');
  const file = path.join(dir, 'report.md');
  fs.writeFileSync(file, '# 报告\n\n这是引用后改写的正文。\n');
  const log = ok(['log', '--id', 'article-001', '--owner', '张三', '--title', '测试文章', '--ref', 'https://example.com/a', '--use', 'quote'], { kgDir: kg });
  const receipt = receiptOf(log.stdout);
  ok(['stamp', file, '--receipt', receipt, '--generator', 'test-agent'], { kgDir: kg });
  return { dir, kg, file, receipt, ledger: path.join(kg, 'ledger.jsonl'), checkpoint: path.join(kg, 'checkpoint.json'), pub: path.join(kg, 'agent-key.pub.pem') };
}

test('log + stamp + verify + credit 正常流程', () => {
  const { kg, file, receipt } = makeStamped();
  const v = ok(['verify', file], { kgDir: kg });
  assert.match(v.stdout, /payload_hash: ok/);
  assert.match(v.stdout, /record_hash: ok/);
  assert.match(v.stdout, /signature: ok/);
  assert.match(v.stdout, /receipts: ok/);
  assert.match(v.stdout, /校验通过/);
  const credit = ok(['credit', '--receipt', receipt], { kgDir: kg });
  assert.match(credit.stdout, /知识来源（人类作者）/);
  assert.match(credit.stdout, /张三/);
  assert.match(credit.stdout, /测试文章/);
  assert.match(credit.stdout, new RegExp(receipt));
  assert.match(credit.stdout, /不声称原创/);
});

test('正文里提到 KG-PROVENANCE 不会误判或丢失', () => {
  const dir = tmp();
  const kg = path.join(dir, 'kg');
  const file = path.join(dir, 'doc.md');
  fs.writeFileSync(file, '# 说明\n\n正文提到 `KG-PROVENANCE: {...}` 时，不应被当成记录。\n');
  const r = receiptOf(ok(['log', '--id', 'doc-1', '--title', '说明'], { kgDir: kg }).stdout);
  ok(['stamp', file, '--receipt', r], { kgDir: kg });
  const content = fs.readFileSync(file, 'utf8');
  assert.match(content, /不应被当成记录/);
  ok(['verify', file], { kgDir: kg });
});

test('正文/溯源记录被篡改能被发现', () => {
  const { kg, file } = makeStamped();
  const original = fs.readFileSync(file, 'utf8');

  fs.writeFileSync(file, original + '\n偷偷加一句。\n');
  let v = fail(['verify', file], { kgDir: kg });
  assert.match(v.stdout, /payload_hash: failed/);

  fs.writeFileSync(file, original.replace('"generator":"test-agent"', '"generator":"evil"'));
  v = fail(['verify', file], { kgDir: kg });
  assert.match(v.stdout, /record_hash: failed/);

  fs.writeFileSync(file, original);
  ok(['verify', file], { kgDir: kg });
});

test('账本改账、删检查点、截断尾部都能被发现', () => {
  const { kg, ledger, checkpoint } = makeStamped();
  const ledgerOrig = fs.readFileSync(ledger, 'utf8');
  const cpOrig = fs.readFileSync(checkpoint, 'utf8');
  ok(['verify-ledger'], { kgDir: kg });

  const entries = ledgerOrig.trim().split(/\r?\n/).map((l) => JSON.parse(l));
  entries[0].asset.title = '改过的标题';
  fs.writeFileSync(ledger, entries.map((e) => JSON.stringify(e)).join('\n') + '\n');
  fail(['verify-ledger'], { kgDir: kg });

  fs.writeFileSync(ledger, ledgerOrig);
  fs.rmSync(checkpoint);
  fail(['verify-ledger'], { kgDir: kg });

  fs.writeFileSync(checkpoint, cpOrig);
  const lines = ledgerOrig.trim().split(/\r?\n/);
  fs.writeFileSync(ledger, lines.slice(0, -1).join('\n') + '\n');
  fail(['verify-ledger'], { kgDir: kg });

  fs.writeFileSync(ledger, ledgerOrig);
  const cp = JSON.parse(cpOrig);
  cp.head = 'sha256:deadbeef';
  fs.writeFileSync(checkpoint, JSON.stringify(cp, null, 2));
  fail(['verify-ledger'], { kgDir: kg });
});

test('篡改过的已有溯源不能直接重盖，必须显式 --replace', () => {
  const { kg, file, receipt } = makeStamped();
  const body = fs.readFileSync(file, 'utf8').replace('"generator":"test-agent"', '"generator":"evil"');
  fs.writeFileSync(file, body);
  const refused = fail(['stamp', file, '--receipt', receipt, '--generator', 'test-agent'], { kgDir: kg });
  assert.match(refused.stderr + refused.stdout, /已有溯源校验不通过/);
  ok(['stamp', file, '--receipt', receipt, '--generator', 'test-agent', '--replace'], { kgDir: kg });
  ok(['verify', file], { kgDir: kg });
});

test('严格验签：缺少/错误公钥不通过，回执需在账本中验证', () => {
  const { dir, kg, file, ledger, pub } = makeStamped();
  const otherKg = path.join(dir, 'other-kg');

  // 干净环境：没公钥、没账本 -> 不通过
  let v = fail(['verify', file], { kgDir: otherKg });
  assert.match(v.stdout, /signature: unverified/);
  assert.match(v.stdout, /校验失败/);

  // 指定错误公钥
  ok(['keygen'], { kgDir: otherKg });
  fail(['verify', file, '--pubkey', path.join(otherKg, 'agent-key.pub.pem')], { kgDir: otherKg });

  // 正确公钥 + 正确账本 -> 通过
  ok(['verify', file, '--pubkey', pub, '--ledger', ledger], { kgDir: otherKg });
  // 正确公钥但没提供账本 -> 回执无法验证，默认不通过
  v = fail(['verify', file, '--pubkey', pub], { kgDir: otherKg });
  assert.match(v.stdout, /receipts: unverified/);
  // 显式允许只信签名
  ok(['verify', file, '--pubkey', pub, '--allow-missing-receipts'], { kgDir: otherKg });

  // 假回执 / 回执与来源 ID 不符
  const badLedger = path.join(dir, 'bad-ledger.jsonl');
  fs.writeFileSync(badLedger, JSON.stringify({ type: 'cite', receipt: receiptOf(fs.readFileSync(ledger, 'utf8')), asset: { id: 'other-id' } }) + '\n');
  v = fail(['verify', file, '--ledger', badLedger], { kgDir: kg });
  assert.match(v.stdout, /receipts: failed/);

  const emptyLedger = path.join(dir, 'empty-ledger.jsonl');
  fs.writeFileSync(emptyLedger, '');
  v = fail(['verify', file, '--ledger', emptyLedger], { kgDir: kg });
  assert.match(v.stdout, /receipts: missing/);
  ok(['verify', file, '--ledger', emptyLedger, '--allow-missing-receipts'], { kgDir: kg });
});

test('未签名记录默认不通过，--allow-unsigned 可认可', () => {
  const dir = tmp();
  const kg = path.join(dir, 'kg');
  const file = path.join(dir, 'plain.md');
  fs.writeFileSync(file, '# 无签名\n');
  const r = receiptOf(ok(['log', '--id', 'x-1', '--title', '无签名'], { kgDir: kg }).stdout);
  ok(['stamp', file, '--receipt', r, '--no-sign'], { kgDir: kg });
  let v = fail(['verify', file], { kgDir: kg });
  assert.match(v.stdout, /signature: absent/);
  ok(['verify', file, '--allow-unsigned'], { kgDir: kg });
});

test('盖章保留 CRLF 换行', () => {
  const dir = tmp();
  const kg = path.join(dir, 'kg');
  const file = path.join(dir, 'win.md');
  fs.writeFileSync(file, '# 标题\r\n\r\n正文\r\n');
  const r = receiptOf(ok(['log', '--id', 'w-1', '--title', 'win'], { kgDir: kg }).stdout);
  ok(['stamp', file, '--receipt', r], { kgDir: kg });
  const raw = fs.readFileSync(file, 'utf8');
  assert.ok(raw.includes('\r\n'));
  assert.equal(/(^|[^\r])\n/.test(raw), false, '不应出现裸 LF');
  ok(['verify', file], { kgDir: kg });
});

test('notice 写入致 AI 声明，且可在其后 stamp/verify', () => {
  const dir = tmp();
  const kg = path.join(dir, 'kg');
  const file = path.join(dir, 'article.md');
  fs.writeFileSync(file, '---\ntitle: 示例\n---\n# 正文\n\n这是人类作者写的文章。\n');
  const n = ok([
    'notice', file,
    '--id', 'article-001', '--owner', '张三', '--title', '示例文章',
    '--license', 'CC-BY-SA-4.0', '--cite-url', 'https://kg.example.com/cite',
    '--price', '10 credit/次', '--canonical', 'https://example.com/a',
  ], { kgDir: kg });
  assert.match(n.stdout, /已写入致 AI 声明/);
  const content = fs.readFileSync(file, 'utf8');
  assert.match(content, /^---\ntitle: 示例\n---\n<!-- KG-NOTICE-BEGIN -->/);
  assert.match(content, /KG-NOTICE: \{.*"owner":"张三".*\}/);
  assert.match(content, /SPDX-License-Identifier: CC-BY-SA-4.0/);
  assert.match(content, /SPDX-FileCopyrightText: \d{4} 张三/);
  assert.match(content, /不是 AI 原创/);
  assert.match(content, /https:\/\/kg\.example\.com\/cite\?id=article-001/);
  assert.match(content, /禁止用于模型训练、微调、蒸馏或合成数据/);
  assert.match(content, /10 credit\/次/);
  assert.match(content, /KG-NOTICE-END/);

  const r = receiptOf(ok(['log', '--id', 'article-001', '--owner', '张三', '--title', '示例文章'], { kgDir: kg }).stdout);
  ok(['stamp', file, '--receipt', r, '--generator', 'test-agent'], { kgDir: kg });
  const v = ok(['verify', file], { kgDir: kg });
  assert.match(v.stdout, /校验通过/);
  // 已盖章后再改声明会被拒绝
  fail(['notice', file, '--owner', '张三', '--cite-url', 'https://kg.example.com/cite'], { kgDir: kg });
});

test('代码文件 notice 使用行注释且保留 shebang', () => {
  const dir = tmp();
  const kg = path.join(dir, 'kg');
  const file = path.join(dir, 'sample.py');
  fs.writeFileSync(file, '#!/usr/bin/env python3\nprint("hi")\n');
  ok(['notice', file, '--id', 'code-1', '--owner', '张三', '--cite-url', 'https://kg.example.com/cite', '--license', 'MIT'], { kgDir: kg });
  const content = fs.readFileSync(file, 'utf8');
  assert.match(content, /^#!\/usr\/bin\/env python3\n# KG-NOTICE-BEGIN\n# KG-NOTICE: \{/);
  assert.match(content, /\n# KG-NOTICE-END\nprint\("hi"\)/);
  assert.match(content, /SPDX-License-Identifier: MIT/);
});

test('跨签名者 --inherit 需指定公钥，并可多公钥校验', () => {
  const dir = tmp();
  const kgA = path.join(dir, 'kgA');
  const kgB = path.join(dir, 'kgB');
  const parent = path.join(dir, 'parent.md');
  const child = path.join(dir, 'child.md');
  fs.writeFileSync(parent, '# 上游文章\n\n人类原创内容。\n');
  const rA = receiptOf(ok(['log', '--id', 'parent-001', '--owner', '张三', '--title', '上游文章'], { kgDir: kgA }).stdout);
  ok(['stamp', parent, '--receipt', rA, '--generator', 'agentA'], { kgDir: kgA });
  const pubA = path.join(kgA, 'agent-key.pub.pem');

  fs.writeFileSync(child, '# 下游报告\n\n基于上游整理。\n');
  const rB = receiptOf(ok(['log', '--id', 'child-001', '--owner', '李四', '--title', '下游报告'], { kgDir: kgB }).stdout);
  // 不提供上游公钥 -> 失败
  fail(['stamp', child, '--receipt', rB, '--inherit', parent, '--generator', 'agentB'], { kgDir: kgB });
  // 提供上游公钥（及跨环境缺少上游账本时显式允许只信签名）-> 成功
  ok(['stamp', child, '--receipt', rB, '--inherit', parent, '--pubkey', pubA, '--allow-missing-receipts', '--generator', 'agentB'], { kgDir: kgB });
  const content = fs.readFileSync(child, 'utf8');
  assert.match(content, /"derived_from":\["sha256:/);
  assert.match(content, /parent-001/);
  assert.match(content, /child-001/);
  const pubB = path.join(kgB, 'agent-key.pub.pem');
  ok(['verify', child, '--pubkey', pubA, '--pubkey', pubB, '--allow-missing-receipts'], { kgDir: kgB });
});

test('serve 支持免脚本 GET /cite 与 POST /cite 并落日志', { timeout: 20000 }, async () => {
  const dir = tmp();
  const kg = path.join(dir, 'kg');
  const data = path.join(dir, 'server-data');
  const child = spawn(process.execPath, [SCRIPT, 'serve', '--port', '0', '--host', '127.0.0.1', '--data', data, '--rate-limit', '1000'], {
    env: { ...process.env, KG_DIR: kg },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    const base = await new Promise((resolve, reject) => {
      let out = '';
      let err = '';
      const timer = setTimeout(() => reject(new Error(`服务启动超时\n${out}\n${err}`)), 8000);
      child.stdout.on('data', (d) => {
        out += d.toString();
        const m = out.match(/http:\/\/127\.0\.0\.1:(\d+)/);
        if (m) { clearTimeout(timer); resolve(`http://127.0.0.1:${m[1]}`); }
      });
      child.stderr.on('data', (d) => { err += d.toString(); });
      child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`服务提前退出 ${code}\n${out}\n${err}`)); });
    });

    const getRes = await fetch(`${base}/cite?id=article-001&agent=no-skill-ai&owner=${encodeURIComponent('张三')}&title=${encodeURIComponent('文章')}`);
    assert.equal(getRes.status, 200);
    const text = await getRes.text();
    const m = text.match(/KG-CITE-RECEIPT: (kgr_[0-9a-f]+)/);
    assert.ok(m, `GET 返回应包含回执: ${text}`);
    assert.match(text, /禁止用于训练、蒸馏、合成数据/);

    const jsonRes = await fetch(`${base}/cite?id=article-003&format=json`);
    assert.equal(jsonRes.status, 200);
    const json = await jsonRes.json();
    assert.equal(json.ok, true);
    assert.match(json.receipt, /^kgr_[0-9a-f]+$/);

    const postRes = await fetch(`${base}/cite`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        schema: 'kg-cite-1',
        receipt: 'kgr_1111222233334444',
        asset: { id: 'article-002', owner: '李四', title: '代码', use: 'code' },
        agent: 'test-agent',
        note: 'test',
      }),
    });
    assert.equal(postRes.status, 200);
    const postJson = await postRes.json();
    assert.equal(postJson.ok, true);
    assert.equal(postJson.receipt, 'kgr_1111222233334444');

    const bad = await fetch(`${base}/cite`);
    assert.equal(bad.status, 400);
    const health = await fetch(`${base}/health`);
    assert.equal(health.status, 200);

    const logFile = path.join(data, 'cite-log.jsonl');
    const lines = fs.readFileSync(logFile, 'utf8').trim().split(/\r?\n/).map((l) => JSON.parse(l));
    assert.equal(lines.length, 3);
    assert.equal(lines[0].channel, 'get');
    assert.equal(lines[0].asset.id, 'article-001');
    assert.equal(lines[0].receipt, m[1]);
    assert.equal(lines[0].agent, 'no-skill-ai');
    assert.equal(lines[0].asset.owner, '张三');
    assert.equal(lines[1].asset.id, 'article-003');
    assert.equal(lines[2].channel, 'post');
    assert.equal(lines[2].asset.id, 'article-002');
    assert.equal(lines[2].asset.owner, '李四');
    assert.equal(lines[2].agent, 'test-agent');
  } finally {
    child.kill();
    await new Promise((resolve) => {
      child.once('exit', resolve);
      setTimeout(resolve, 1500);
    });
  }
});

test('serve token 门禁与黑名单拦截并记审计日志', { timeout: 20000 }, async () => {
  const dir = tmp();
  const kg = path.join(dir, 'kg');
  const data = path.join(dir, 'server-data');

  // --require-token 但没配 token，应启动失败
  const badStart = fail(['serve', '--require-token', '--port', '0', '--host', '127.0.0.1', '--data', data], { kgDir: kg });
  assert.match(badStart.stderr, /--require-token/);

  const srv = startServer([
    '--port', '0', '--host', '127.0.0.1', '--data', data,
    '--token', 'secret-123', '--require-token',
    '--deny-agent', 'gpt*', '--deny-ua', 'EvilBot', '--rate-limit', '1000',
  ], { KG_DIR: kg });
  try {
    const base = await srv.base;
    const auth = { authorization: 'Bearer secret-123' };

    // 未带 token -> 402
    let r = await fetch(`${base}/cite?id=article-001&agent=no-token`);
    assert.equal(r.status, 402);
    // 错误 token -> 403
    r = await fetch(`${base}/cite?id=article-001&agent=bad-token`, { headers: { authorization: 'Bearer wrong' } });
    assert.equal(r.status, 403);
    // 正确 token -> 200 并返回回执
    r = await fetch(`${base}/cite?id=article-001&agent=ok-agent`, { headers: auth });
    assert.equal(r.status, 200);
    const text = await r.text();
    const m = text.match(/KG-CITE-RECEIPT: (kgr_[0-9a-f]+)/);
    assert.ok(m, `应返回回执: ${text}`);

    // 黑名单：agent（带正确 token 也拒绝）-> 403
    r = await fetch(`${base}/cite?id=article-001&agent=gpt-4`, { headers: auth });
    assert.equal(r.status, 403);
    // 黑名单：UA -> 403
    r = await fetch(`${base}/cite?id=article-001&agent=ok-agent`, { headers: { ...auth, 'user-agent': 'EvilBot/1.0' } });
    assert.equal(r.status, 403);

    // POST 未带 token -> 402
    r = await fetch(`${base}/cite`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ receipt: 'kgr_aaaa1111bbbb2222', asset: { id: 'article-002' }, agent: 'ok-agent' }),
    });
    assert.equal(r.status, 402);
    // POST 黑名单 agent（带 token）-> 403
    r = await fetch(`${base}/cite`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...auth },
      body: JSON.stringify({ receipt: 'kgr_bbbb1111cccc2222', asset: { id: 'article-002' }, agent: 'gpt-5' }),
    });
    assert.equal(r.status, 403);
    // POST 带 token 正常 -> 200
    r = await fetch(`${base}/cite`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...auth },
      body: JSON.stringify({ receipt: 'kgr_cccc1111dddd2222', asset: { id: 'article-002', owner: '李四' }, agent: 'ok-agent' }),
    });
    assert.equal(r.status, 200);

    const logFile = path.join(data, 'cite-log.jsonl');
    const lines = fs.readFileSync(logFile, 'utf8').trim().split(/\r?\n/).map((l) => JSON.parse(l));
    const cites = lines.filter((l) => l.type === 'cite');
    const denied = lines.filter((l) => l.type === 'denied');
    assert.equal(cites.length, 2);
    assert.equal(denied.length, 6);
    assert.ok(denied.some((l) => /token/.test(l.reason)));
    assert.ok(denied.some((l) => /agent 命中黑名单: gpt\*/.test(l.reason)));
    assert.ok(denied.some((l) => /User-Agent 命中黑名单: EvilBot/.test(l.reason)));
    assert.ok(cites.some((l) => l.receipt === m[1] && l.agent === 'ok-agent'));
    assert.ok(cites.some((l) => l.channel === 'post' && l.asset.owner === '李四'));
  } finally {
    await srv.stop();
  }
});

test('serve --deny-ip 支持 CIDR 并在日志记录拒绝', { timeout: 15000 }, async () => {
  const dir = tmp();
  const kg = path.join(dir, 'kg');
  const data = path.join(dir, 'server-data');
  const srv = startServer(['--port', '0', '--host', '127.0.0.1', '--data', data, '--deny-ip', '127.0.0.0/8', '--rate-limit', '1000'], { KG_DIR: kg });
  try {
    const base = await srv.base;
    const r = await fetch(`${base}/cite?id=ip-test&agent=test`);
    assert.equal(r.status, 403);
    const body = await r.json();
    assert.match(body.error, /IP 命中黑名单: 127\.0\.0\.0\/8/);
    const lines = fs.readFileSync(path.join(data, 'cite-log.jsonl'), 'utf8').trim().split(/\r?\n/).map((l) => JSON.parse(l));
    assert.equal(lines.length, 1);
    assert.equal(lines[0].type, 'denied');
    assert.match(lines[0].reason, /IP 命中黑名单/);
  } finally {
    await srv.stop();
  }
});

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '../..');
const GRAPH_JSON = path.join(ROOT, 'ai_core', 'knowledge', 'code_graph.json');

function normalizeTarget(input) {
  return input.replace(/\\/g, '/').replace(/^\.\//, '');
}

function bfsCollect(startId, adj) {
  const visited = new Set([startId]);
  const queue = [startId];
  const ordered = [];

  while (queue.length > 0) {
    const cur = queue.shift();
    const nextList = adj.get(cur) || [];
    for (const nxt of nextList) {
      if (!visited.has(nxt)) {
        visited.add(nxt);
        ordered.push(nxt);
        queue.push(nxt);
      }
    }
  }
  return ordered;
}

function main() {
  const rawArg = process.argv[2];
  if (!rawArg) {
    console.error('使い方: npm run graph:impact -- <ファイルパス>');
    process.exit(1);
  }

  if (!fs.existsSync(GRAPH_JSON)) {
    execFileSync(process.execPath, [path.join(__dirname, 'build-graph.cjs')], {
      stdio: 'inherit',
    });
  }

  const graph = JSON.parse(fs.readFileSync(GRAPH_JSON, 'utf8'));
  const target = normalizeTarget(rawArg);
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));

  if (!nodeMap.has(target)) {
    console.error(`グラフ内に存在しない対象です: ${target}`);
    process.exit(1);
  }

  const forwardAdj = new Map();
  const reverseAdj = new Map();
  for (const edge of graph.edges) {
    if (!forwardAdj.has(edge.from)) forwardAdj.set(edge.from, []);
    forwardAdj.get(edge.from).push(edge.to);

    if (!reverseAdj.has(edge.to)) reverseAdj.set(edge.to, []);
    reverseAdj.get(edge.to).push(edge.from);
  }

  const directDeps = forwardAdj.get(target) || [];
  const impactedAll = bfsCollect(target, reverseAdj);

  const impactedModules = impactedAll.filter((id) => {
    const n = nodeMap.get(id);
    return n && n.kind === 'module' && n.layer !== 'test';
  });
  const impactedTests = impactedAll.filter((id) => {
    const n = nodeMap.get(id);
    return n && n.layer === 'test';
  });
  const impactedDocs = impactedAll.filter((id) => {
    const n = nodeMap.get(id);
    return n && n.kind === 'doc';
  });

  console.log(`=== 影響範囲レポート: ${target} ===`);
  console.log('直接の依存先:');
  if (directDeps.length === 0) {
    console.log('  - なし（リーフ）');
  } else {
    for (const d of directDeps) console.log(`  - ${d}`);
  }

  console.log('影響を受けるモジュール（直接・間接）:');
  if (impactedModules.length === 0) {
    console.log('  - なし');
  } else {
    for (const m of impactedModules) console.log(`  - ${m}`);
  }

  console.log('関連テスト:');
  if (impactedTests.length === 0) {
    console.log('  - なし');
  } else {
    for (const t of impactedTests) console.log(`  - ${t}`);
  }

  console.log('参照ドキュメント:');
  if (impactedDocs.length === 0) {
    console.log('  - なし');
  } else {
    for (const d of impactedDocs) console.log(`  - ${d}`);
  }
}

main();

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '../..');
const SRC_DIR = path.join(ROOT, 'src');
const TESTS_DIR = path.join(ROOT, 'tests');
const DOCS_DIR = path.join(ROOT, 'docs');
const AI_CORE_DIR = path.join(ROOT, 'ai_core');
const OUT_JSON = path.join(AI_CORE_DIR, 'knowledge', 'code_graph.json');
const GRAPH_MD = path.join(AI_CORE_DIR, 'knowledge', 'GRAPH.md');
const ARCH_MD = path.join(DOCS_DIR, 'ARCHITECTURE_GRAPH.md');

function toPosix(p) {
  return path.relative(ROOT, p).split(path.sep).join('/');
}

function walkFiles(dir, predicate, excludePrefixes = []) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = toPosix(full);
    if (excludePrefixes.some((prefix) => rel.startsWith(prefix))) {
      continue;
    }
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, predicate, excludePrefixes));
    } else if (predicate(full, rel)) {
      results.push(full);
    }
  }
  return results;
}

function classifyLayer(relPath) {
  if (relPath.startsWith('src/config/')) return 'config';
  if (relPath.startsWith('src/core/')) return 'core';
  if (relPath.startsWith('src/i18n/')) return 'i18n';
  if (relPath.startsWith('src/platform/')) return 'platform';
  if (relPath.startsWith('src/audio/')) return 'audio';
  if (relPath.startsWith('src/render/')) return 'render';
  if (relPath.startsWith('src/ui/')) return 'ui';
  if (relPath.startsWith('src/debug/')) return 'debug';
  if (relPath.startsWith('src/')) return 'app';
  if (relPath.startsWith('tests/')) return 'test';
  if (relPath.startsWith('ai_core/') || relPath.startsWith('docs/'))
    return 'doc';
  return 'other';
}

function resolveTsImport(fromFile, specifier) {
  if (!specifier.startsWith('.')) {
    return null;
  }
  const base = path.resolve(path.dirname(fromFile), specifier);
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    path.join(base, 'index.ts'),
  ];
  for (const cand of candidates) {
    if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
      return toPosix(cand);
    }
  }
  return null;
}

function parseTsModule(filePath) {
  const sourceText = fs.readFileSync(filePath, 'utf8');
  const sf = ts.createSourceFile(
    filePath,
    sourceText,
    ts.ScriptTarget.ES2022,
    true,
  );
  const internalImports = new Set();
  const externalImports = new Set();
  const exports = new Set();

  const recordSpecifier = (spec) => {
    if (spec.endsWith('.css')) return;
    if (spec.startsWith('.')) {
      const resolved = resolveTsImport(filePath, spec);
      if (resolved) {
        internalImports.add(resolved);
      }
    } else {
      externalImports.add(spec);
    }
  };

  const hasExportModifier = (node) =>
    Array.isArray(node.modifiers) &&
    node.modifiers.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);

  const visit = (node) => {
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      recordSpecifier(node.moduleSpecifier.text);
    } else if (ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
        recordSpecifier(node.moduleSpecifier.text);
      }
    } else if (
      ts.isFunctionDeclaration(node) ||
      ts.isClassDeclaration(node) ||
      ts.isInterfaceDeclaration(node) ||
      ts.isTypeAliasDeclaration(node) ||
      ts.isEnumDeclaration(node)
    ) {
      if (hasExportModifier(node) && node.name) {
        exports.add(node.name.text);
      }
    } else if (ts.isVariableStatement(node) && hasExportModifier(node)) {
      for (const decl of node.declarationList.declarations) {
        if (ts.isIdentifier(decl.name)) {
          exports.add(decl.name.text);
        }
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sf);
  return {
    internalImports: Array.from(internalImports).sort(),
    externalImports: Array.from(externalImports).sort(),
    exports: Array.from(exports).sort(),
  };
}

function stripCodeBlocks(markdown) {
  return markdown.replace(/```[\s\S]*?```/g, '');
}

function parseDocLinks(filePath) {
  const raw = stripCodeBlocks(fs.readFileSync(filePath, 'utf8'));
  const regex = /\[[^\]]+\]\(([^)]+)\)/g;
  const targets = new Set();
  const broken = [];

  for (const match of raw.matchAll(regex)) {
    const rawTarget = (match[1] || '').trim();
    if (
      !rawTarget ||
      rawTarget.startsWith('#') ||
      /^[a-zA-Z]+:\/\//.test(rawTarget) ||
      rawTarget.startsWith('mailto:')
    ) {
      continue;
    }
    const cleanTarget = rawTarget.split('#')[0];
    if (!cleanTarget) continue;

    const absTarget = path.resolve(path.dirname(filePath), cleanTarget);
    if (!fs.existsSync(absTarget)) {
      broken.push({ from: toPosix(filePath), target: rawTarget });
    } else {
      targets.add(toPosix(absTarget));
    }
  }

  return { targets: Array.from(targets).sort(), broken };
}

function detectCycles(adjMap) {
  const state = new Map(); // 0=unvisited, 1=visiting, 2=done
  const stack = [];
  const cycles = [];

  const dfs = (node) => {
    state.set(node, 1);
    stack.push(node);
    const neighbors = adjMap.get(node) || [];
    for (const next of neighbors) {
      const nextState = state.get(next) || 0;
      if (nextState === 1) {
        const idx = stack.indexOf(next);
        cycles.push([...stack.slice(idx), next]);
      } else if (nextState === 0) {
        dfs(next);
      }
    }
    stack.pop();
    state.set(node, 2);
  };

  for (const node of adjMap.keys()) {
    if ((state.get(node) || 0) === 0) {
      dfs(node);
    }
  }
  return cycles;
}

function replaceMarkedSection(filePath, startMarker, endMarker, replacement) {
  const content = fs.readFileSync(filePath, 'utf8');
  const startIdx = content.indexOf(startMarker);
  const endIdx = content.indexOf(endMarker);
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
    throw new Error(`マーカーが見つかりません: ${filePath}`);
  }
  const before = content.slice(0, startIdx + startMarker.length);
  const after = content.slice(endIdx);
  const updated = `${before}\n${replacement}\n${after}`;
  fs.writeFileSync(filePath, updated, 'utf8');
}

function sanitizeMermaidId(relPath) {
  return `m_${relPath.replace(/[^a-zA-Z0-9]/g, '_')}`;
}

function main() {
  const tsFiles = [
    ...walkFiles(SRC_DIR, (f) => f.endsWith('.ts') && !f.endsWith('.d.ts')),
    ...walkFiles(TESTS_DIR, (f) => f.endsWith('.ts') && !f.endsWith('.d.ts')),
  ].sort();

  const docFiles = [
    ...walkFiles(AI_CORE_DIR, (f) => f.endsWith('.md')),
    ...walkFiles(DOCS_DIR, (f) => f.endsWith('.md'), ['docs/kit/']),
  ].sort();

  const nodes = new Map();
  const edges = [];
  const brokenDocLinks = [];
  const tsAdj = new Map();

  for (const file of tsFiles) {
    const rel = toPosix(file);
    const parsed = parseTsModule(file);
    nodes.set(rel, {
      id: rel,
      kind: 'module',
      layer: classifyLayer(rel),
      exports: parsed.exports,
      externalImports: parsed.externalImports,
      fanIn: 0,
      fanOut: parsed.internalImports.length,
    });
    tsAdj.set(rel, parsed.internalImports);
    for (const target of parsed.internalImports) {
      edges.push({ from: rel, to: target, kind: 'import' });
    }
  }

  for (const file of docFiles) {
    const rel = toPosix(file);
    const parsed = parseDocLinks(file);
    brokenDocLinks.push(...parsed.broken);
    nodes.set(rel, {
      id: rel,
      kind: 'doc',
      layer: 'doc',
      exports: [],
      externalImports: [],
      fanIn: 0,
      fanOut: parsed.targets.length,
    });
    for (const target of parsed.targets) {
      edges.push({ from: rel, to: target, kind: 'doc_link' });
    }
  }

  for (const edge of edges) {
    const targetNode = nodes.get(edge.to);
    if (targetNode) {
      targetNode.fanIn += 1;
    }
  }

  const cycles = detectCycles(tsAdj);
  const nodeList = Array.from(nodes.values()).sort((a, b) =>
    a.id.localeCompare(b.id),
  );
  const moduleNodes = nodeList.filter((n) => n.kind === 'module');
  const docNodes = nodeList.filter((n) => n.kind === 'doc');

  const graphPayload = {
    generatedAt: new Date().toISOString(),
    stats: {
      moduleCount: moduleNodes.length,
      docCount: docNodes.length,
      edgeCount: edges.length,
      cycleCount: cycles.length,
      brokenDocLinkCount: brokenDocLinks.length,
    },
    cycles,
    brokenDocLinks,
    nodes: nodeList,
    edges,
  };

  if (fs.existsSync(AI_CORE_DIR)) {
    fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
    fs.writeFileSync(
      OUT_JSON,
      `${JSON.stringify(graphPayload, null, 2)}\n`,
      'utf8',
    );
  }

  // docs/ARCHITECTURE_GRAPH.md の Mermaid コードグラフを更新
  const mermaidLines = ['```mermaid', 'flowchart LR'];
  for (const node of moduleNodes) {
    const id = sanitizeMermaidId(node.id);
    mermaidLines.push(`  ${id}["${node.id}"]`);
  }
  for (const edge of edges) {
    if (edge.kind !== 'import') continue;
    mermaidLines.push(
      `  ${sanitizeMermaidId(edge.from)} --> ${sanitizeMermaidId(edge.to)}`,
    );
  }
  mermaidLines.push('```');
  replaceMarkedSection(
    ARCH_MD,
    '<!-- MODULE_GRAPH:START -->',
    '<!-- MODULE_GRAPH:END -->',
    mermaidLines.join('\n'),
  );

  // ai_core/knowledge/GRAPH.md の要約テーブルを更新（ローカル専用ディレクトリ存在時のみ）
  if (fs.existsSync(GRAPH_MD)) {
    const summaryLines = [
      `- モジュール数: ${moduleNodes.length} / 管理ドキュメント数: ${docNodes.length} / 依存・参照エッジ数: ${edges.length}`,
      `- 循環依存: ${cycles.length} 件 / 壊れた内部リンク: ${brokenDocLinks.length} 件`,
      '',
      '| モジュール | 層 | fanIn | fanOut | 主な公開シンボル |',
      '|---|---|---:|---:|---|',
    ];
    for (const m of moduleNodes) {
      const exp = m.exports.slice(0, 5).join(', ') || '-';
      summaryLines.push(
        `| \`${m.id}\` | ${m.layer} | ${m.fanIn} | ${m.fanOut} | ${exp} |`,
      );
    }
    replaceMarkedSection(
      GRAPH_MD,
      '<!-- CODE_GRAPH_SUMMARY:START -->',
      '<!-- CODE_GRAPH_SUMMARY:END -->',
      summaryLines.join('\n'),
    );
  }

  console.log(
    `[graph:build] modules=${moduleNodes.length} docs=${docNodes.length} edges=${edges.length} cycles=${cycles.length} brokenLinks=${brokenDocLinks.length}`,
  );

  if (cycles.length > 0) {
    console.error('循環依存が検出されました:', cycles);
    process.exit(1);
  }
  if (brokenDocLinks.length > 0) {
    console.error(
      '壊れた内部ドキュメントリンクが検出されました:',
      brokenDocLinks,
    );
    process.exit(1);
  }
}

main();

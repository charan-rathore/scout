import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

/** Every .ts/.tsx under a directory (tests included: a test is a real user of an export). */
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name);
  return entry.isDirectory() ? walk(path) : /\.tsx?$/.test(entry.name) ? [path] : [];
});

const files = [...walk('apps/web/src'), ...walk('apps/web/test')];
const sources = files.map((file) => ({ file, text: readFileSync(file, 'utf8'), tree: ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.ES2022, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS) }));

/** Exported declarations of a module: functions, classes, consts and types. */
function exportedNames(tree) {
  const out = [];
  for (const statement of tree.statements) {
    const exported = statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    if (!exported) continue;
    if (statement.modifiers.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)) continue;
    const names = ts.isVariableStatement(statement)
      ? statement.declarationList.declarations.map((d) => d.name)
      : [statement.name];
    for (const name of names) if (name && ts.isIdentifier(name)) out.push({ name: name.text, node: name });
  }
  return out;
}

/** Identifiers with this text anywhere in the repository's web sources, excluding the declaration itself. */
function referencedOutside(entry, owner) {
  let count = 0;
  for (const source of sources) {
    const visit = (node) => {
      if (ts.isIdentifier(node) && node.text === entry.name && !(source.file === owner && node.pos === entry.node.pos)) count += 1;
      ts.forEachChild(node, visit);
    };
    visit(source.tree);
  }
  return count;
}

const unused = [];
for (const source of sources) {
  if (!source.file.startsWith('apps/web/src/') || /\.test\.tsx?$/.test(source.file)) continue;
  for (const entry of exportedNames(source.tree)) {
    if (referencedOutside(entry, source.file) === 0) {
      const line = source.tree.getLineAndCharacterOfPosition(entry.node.getStart(source.tree)).line + 1;
      unused.push(`${source.file}:${line} ${entry.name}`);
    }
  }
}
if (unused.length) throw new Error(`Unused web exports:\n${unused.join('\n')}`);
console.log('Unused web exports: none');

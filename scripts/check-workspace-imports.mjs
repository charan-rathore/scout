import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { posix } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { exportsPath } from "./export-map.mjs";

const root = new URL("../", import.meta.url);
const trackedPaths = execFileSync("git", [
  "ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", "apps", "packages",
], { cwd: root, encoding: "utf8" }).split("\0");
const read = (path) => readFileSync(new URL(path, root), "utf8");
const workspaces = new Map();
for (const path of trackedPaths.filter((path) => /^(apps|packages)\/[^/]+\/package\.json$/.test(path))) {
  if (!existsSync(new URL(path, root))) continue;
  const manifest = JSON.parse(read(path));
  workspaces.set(posix.dirname(path), manifest);
}
const byName = new Map([...workspaces.values()].map((manifest) => [manifest.name, manifest]));

for (const path of new Set(trackedPaths)) {
  const owner = /^(?:apps|packages)\/[^/]+(?=\/src\/)/.exec(path)?.[0];
  if (!owner || !/\.[cm]?[jt]sx?$/.test(path) || !existsSync(new URL(path, root))) continue;

  const manifest = workspaces.get(owner);
  const dependencies = { ...manifest.dependencies, ...manifest.peerDependencies, ...manifest.optionalDependencies };
  const source = ts.createSourceFile(fileURLToPath(new URL(path, root)), read(path), ts.ScriptTarget.Latest);
  const report = (node, message) => {
    const { line, character } = source.getLineAndCharacterOfPosition(node.getStart(source));
    console.error(`${path}:${line + 1}:${character + 1} ${message}`);
    process.exitCode = 1;
  };

  function visit(node) {
    let target;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) target = node.moduleSpecifier;
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) target = node.argument.literal;
    if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      target = node.moduleReference.expression;
    }
    if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword
        || (ts.isIdentifier(node.expression) && node.expression.text === "require"))) target = node.arguments[0];
    if (target && ts.isStringLiteralLike(target)) {
      const specifier = target.text;
      const name = specifier.split("/").slice(0, 2).join("/");
      if (specifier.startsWith("@scout/")) {
        const subpath = specifier === name ? "." : `./${specifier.slice(name.length + 1)}`;
        if (!exportsPath(byName.get(name)?.exports, subpath)) {
          report(target, `Import only exported workspace paths: ${specifier}`);
        } else if (name !== manifest.name && !Object.hasOwn(dependencies, name)) {
          report(target, `Declare ${name} in ${owner}/package.json.`);
        }
      } else if (specifier.startsWith(".") && !specifier.endsWith(".json")) {
        const resolved = posix.normalize(posix.join(posix.dirname(path), specifier));
        const destination = /^(?:apps|packages)\/[^/]+/.exec(resolved)?.[0];
        if (destination !== owner && workspaces.has(destination)) {
          report(target, `Use the public export of ${workspaces.get(destination).name}.`);
        }
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(source);
}

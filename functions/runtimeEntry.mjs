import ts from "typescript";

// Keep src/index.ts as the single list of public functions. Literal require paths
// let esbuild bundle each module once while deferring its top-level code.
export function runtimeEntry(source) {
  const index = ts.createSourceFile("index.ts", source, ts.ScriptTarget.Latest);
  const loaders = [];
  for (const statement of index.statements) {
    if (!ts.isExportDeclaration(statement)) continue;
    const { exportClause, moduleSpecifier } = statement;
    if (
      !exportClause || !ts.isNamedExports(exportClause) ||
      !moduleSpecifier || !ts.isStringLiteral(moduleSpecifier)
    ) {
      throw new Error("Use named re-exports for Functions in src/index.ts");
    }
    for (const specifier of exportClause.elements) {
      const name = JSON.stringify(specifier.name.text);
      const key = JSON.stringify((specifier.propertyName ?? specifier.name).text);
      const path = JSON.stringify(moduleSpecifier.text);
      loaders.push(`${name}: () => require(${path})[${key}]`);
    }
  }
  return `
    require("./options");
    const loaders = { ${loaders.join(",\n")} };
    const target = process.env.FUNCTION_TARGET;
    module.exports = Object.hasOwn(loaders, target)
      ? { [target]: loaders[target]() }
      : require("./index");
  `;
}

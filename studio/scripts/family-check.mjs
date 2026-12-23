import { globSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import postcss from "postcss";
import ts from "typescript";

const namedColours = new Set(`
aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond
blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue
cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey
darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon
darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet
deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen
fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew
hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon
lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey
lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey
lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine
mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen
mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite
navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen
paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple
rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell
sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan
teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen
`.trim().split(/\s+/));

const colourFunction = /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\($/i;
const hexColour = /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;

// Consume comments, strings and URLs as complete tokens so their contents are
// invisible to the colour rules. Keep hyphens in names such as --accent-red.
const quoted = /"(?:\\[^]|[^"\\])*"|'(?:\\[^]|[^'\\])*'/;
const url = "url\\((?:\\\\[^]|" + quoted.source + "|[^)'\"\\\\])*\\)";
const tokens = new RegExp([
  /\/\*[^]*?\*\//.source,
  quoted.source,
  url,
  /#?[\w\u0080-\uFFFF-]+\(?/.source,
].join("|"), "gi");

export function lintColours(css, file) {
  const findings = [];
  postcss.parse(css, { from: file, map: false }).walkDecls(decl => {
    // The raw value preserves newlines, even inside comments.
    const raw = decl.raws.value?.raw ?? decl.value;
    const start = decl.prop.length + decl.raws.between.length;
    for (const match of raw.matchAll(tokens)) {
      const value = match[0];
      if (hexColour.test(value) || colourFunction.test(value) || namedColours.has(value.toLowerCase())) {
        const { line } = decl.positionInside(start + match.index);
        findings.push({ file, line, value });
      }
    }
  });
  return findings;
}

export function kitUsers(root) {
  return globSync("apps/*/package.json", { cwd: root }).sort().flatMap(path => {
    const file = join(root, path);
    const pkg = JSON.parse(readFileSync(file, "utf8"));
    return Object.hasOwn(pkg.dependencies ?? {}, "@napplets/family-kit")
      ? [dirname(file)]
      : [];
  });
}

// Static adoption check only. The Playwright test itself runs in guests:verify.
// Require a real kit import used in a test, not just a mention in a comment,
// string, skipped test or import declaration.
function usesAccentFills(file) {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest);
  const probes = new Set();
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) ||
        statement.moduleSpecifier.text !== "@napplets/family-kit/testing" ||
        statement.importClause?.isTypeOnly) continue;
    const bindings = statement.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    for (const item of bindings.elements) {
      if (!item.isTypeOnly && (item.propertyName ?? item.name).text === "accentFills") {
        probes.add(item.name.text);
      }
    }
  }
  if (!probes.size) return false;
  const probe = node => ts.isIdentifier(node) && probes.has(node.text);
  function visit(node, inTest = false) {
    if (ts.isCallExpression(node)) {
      const fn = node.expression;
      if (ts.isIdentifier(fn) && fn.text === "test" && node.arguments.length) {
        return visit(node.arguments.at(-1), true);
      }
      if (inTest && probe(fn)) return true;
      if (ts.isPropertyAccessExpression(fn)) {
        if (["skip", "fixme"].includes(fn.name.text)) return false;
        if (inTest && fn.name.text === "evaluate" && node.arguments.length && probe(node.arguments[0])) return true;
      }
    }
    return ts.forEachChild(node, child => visit(child, inTest));
  }
  return visit(source);
}

export function check(root, users = kitUsers(root)) {
  const findings = [];
  for (const app of users) {
    const name = relative(root, app).split(sep).join("/");
    for (const file of globSync("src/**/*.css", { cwd: app }).sort()) {
      const css = readFileSync(join(app, file), "utf8");
      const path = name + "/" + file.split(sep).join("/");
      for (const { line, value } of lintColours(css, path)) {
        findings.push(`${path}:${line}: raw colour ${value}`);
      }
    }
    const tests = globSync("tests/**/*.{test,spec}.{js,ts,mjs,mts,jsx,tsx}", { cwd: app });
    if (!tests.some(file => usesAccentFills(join(app, file)))) {
      findings.push(name + ": no test uses accentFills");
    }
  }
  return findings;
}

if (import.meta.main) {
  const root = process.cwd();
  const users = kitUsers(root);
  const findings = check(root, users);
  for (const finding of findings) console.error(finding);
  console.log("family check: %d napplets, %d findings", users.length, findings.length);
  if (findings.length) process.exitCode = 1;
}

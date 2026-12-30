import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import ts from "typescript";

const colorProperty = /^(?:color|bgcolor|bg|text|fill|stroke|background(?:-?(?:color|image))?|(?:border|outline)(?:-?(?:top|right|bottom|left))?(?:-?color)?|(?:box|text)-?shadow)$/i;

function hasFixedColor(source: string, path = "sample.tsx") {
  if (/#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})\b|\b(?:rgba?|hsla?)\s*\(|\bcommon\.(?:white|black)\b/i.test(source)) {
    return true;
  }

  const { style } = document.createElement("span");
  function hasNamedColor(value: string) {
    return value.split(/[\s,()]+/).some(word => {
      if (/^gr[ae]y\.(?:A?\d+)$/i.test(word)) return true;
      if (!/^[a-z]+$/i.test(word) || /^(?:transparent|currentcolor|inherit|initial|unset|revert|field|menu)$/i.test(word)) {
        return false;
      }
      style.color = "";
      style.color = word;
      return style.color !== "";
    });
  }

  if (path.endsWith(".css")) {
    return [...source.matchAll(/(?:^|[;{])\s*([\w-]+)\s*:\s*([^;{}]+)/g)]
      .some(([, property, value]) => colorProperty.test(property) && hasNamedColor(value));
  }
  if (!/\.tsx?$/.test(path)) return false;

  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
  function visit(node: ts.Node, inColorValue = false): true | undefined {
    if (inColorValue && (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) && hasNamedColor(node.text)) return true;
    if (ts.isPropertyAssignment(node) || ts.isJsxAttribute(node)) {
      const name = node.name;
      const isColor = (ts.isIdentifier(name) || ts.isStringLiteral(name)) && colorProperty.test(name.text);
      return node.initializer && visit(node.initializer, inColorValue || isColor);
    }
    return ts.forEachChild(node, child => visit(child, inColorValue));
  }
  return visit(file) === true;
}

it.each([
  'const sx = { background: "linear-gradient(135deg, white, navy)" };',
  'const sx = { boxShadow: "0 0 4px black, 0 1px 2px navy" };',
  'const sx = { bg: "navy" };',
  'const sx = { text: "white" };',
  'const sx = { border: `${w}px solid white` };',
  'const sx = { bgcolor: "white" };',
  'const sx = { color: "black" };',
  'const sx = { bgcolor: "grey.100" };',
  'const box = <Box color="rebeccapurple" />;',
  'const sx = { borderTop: "1px solid navy" };',
  'const sx = { color: { xs: "text.primary", sm: "DarkSlateGray" } };',
])("detects a fixed color in %s", source => {
  expect(hasFixedColor(source)).toBe(true);
});

it.each([
  'const title = "white";',
  'const title = \'Use color: "black" for printing\';',
  'const box = <Box title="black">White</Box>;',
  'const sx = { color: "text.secondary", bgcolor: "transparent" };',
  'const sx = { color: "field", bgcolor: "menu" };',
])("allows text and theme colors in %s", source => {
  expect(hasFixedColor(source)).toBe(false);
});

it("keeps fixed colors only in the theme", () => {
  const files = readdirSync("src", { recursive: true, withFileTypes: true })
    .filter(file => file.isFile())
    .map(file => `${file.parentPath}/${file.name}`)
    .filter(path => path !== "src/app/theme.ts" && hasFixedColor(readFileSync(path, "utf8"), path));
  expect(files).toEqual([]);
});

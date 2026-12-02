import type { Element } from "hast";
import type { Nodes } from "mdast";
import type { Handler, Handlers } from "mdast-util-to-hast";
import Markdown from "react-markdown";
import remarkDirective from "remark-directive";
import remarkGfm from "remark-gfm";
import type {} from "remark-parse";
import type { PluggableList, Processor } from "unified";
import { NOTE_COLORS } from "../app/noteMarkup";

type Mode = "note" | "title";

function restrictSyntax(this: Processor) {
  const data = this.data();
  data.fromMarkdownExtensions = data.fromMarkdownExtensions?.flat().map(extension =>
    extension.enter?.literalAutolink ? { ...extension, transforms: [] } : extension
  );
  (data.micromarkExtensions ??= []).push({
    disable: { null: [
      "headingAtx", "setextUnderline", "list", "blockQuote", "codeIndented", "codeFenced",
      "codeText", "thematicBreak", "htmlFlow", "htmlText", "definition", "autolink",
      "table", "characterEscape", "characterReference", "hardBreakEscape",
      "gfmFootnoteDefinition", "gfmFootnoteCall",
    ] },
  });
}

const plugins: PluggableList = [remarkDirective, [remarkGfm, { singleTilde: false }], restrictSyntax];

function inlineHandlers(source: string, offset: number, mode: Mode): Handlers {
  const raw = (node: Nodes) => source.slice(node.position?.start.offset, node.position?.end.offset);
  function literal(node: Nodes): Element {
    return {
      type: "element", tagName: "span",
      properties: { "data-src-start": offset + (node.position?.start.offset ?? 0) },
      children: [{ type: "text", value: raw(node) }],
    };
  }
  const asText: Handler = (_, node) => literal(node);
  const emphasis: Handler = (state, node) => {
    if (!raw(node).startsWith("*")) return literal(node);
    return {
      type: "element", tagName: node.type === "strong" ? "strong" : "em",
      properties: {}, children: state.all(node),
    };
  };
  return {
    text: asText, image: asText, leafDirective: asText, containerDirective: asText,
    emphasis, strong: emphasis,
    link(state, node) {
      if (mode === "title" || !/^(?:\[|https?:\/\/)/i.test(raw(node)) || !/^(?:https?:|mailto:)/i.test(node.url)) {
        return literal(node);
      }
      return {
        type: "element", tagName: "a",
        properties: { href: node.url, target: "_blank", rel: ["noopener", "noreferrer"] },
        children: state.all(node),
      };
    },
    textDirective(state, node) {
      const token = raw(node);
      if (!Object.hasOwn(NOTE_COLORS, node.name) || !token.startsWith(":" + node.name + "[") || !token.endsWith("]")) {
        return literal(node);
      }
      return {
        type: "element", tagName: "span",
        properties: { style: "color:" + NOTE_COLORS[node.name as keyof typeof NOTE_COLORS] },
        children: state.all(node),
      };
    },
  };
}

export function renderInline(source: string, offset: number, mode: Mode) {
  const content = source.trim();
  const start = source.indexOf(content);
  const end = start + content.length;
  return <>
    {start > 0 && <span data-src-start={offset}>{source.slice(0, start)}</span>}
    <Markdown remarkPlugins={plugins} remarkRehypeOptions={{ handlers: inlineHandlers(content, offset + start, mode) }}
      components={{ p: ({ children }) => <>{children}</> }}>
      {content}
    </Markdown>
    {end < source.length && <span data-src-start={offset + end}>{source.slice(end)}</span>}
  </>;
}


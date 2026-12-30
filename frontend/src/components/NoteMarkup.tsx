// INPUT: Stored Note Markup and its display mode
// OUTPUT: Styled note blocks or inline title text
// EFFECT: Maps rendered text to positions in the stored source
import "./NoteMarkup.css";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { isLiteralListLine, toPlainText } from "../app/noteMarkup";

import { parser, loadNoteMarkupParser } from "./loadNoteMarkupParser";

type Mode = "note" | "title";

function MarkedSegment({ source, offset, mode }: { source: string; offset: number; mode: Mode }) {
  const [module, setModule] = useState(parser);
  useEffect(() => {
    let active = true;
    if (!module) loadNoteMarkupParser().then(result => { if (active && result) setModule(result); });
    return () => { active = false; };
  }, [module]);
  return module ? module.renderInline(source, offset, mode) : <span data-src-start={offset}>{source}</span>;
}

function inline(source: string, offset: number, mode: Mode) {
  if (/\*(?=\S).*?\S\*|~~.+?~~|:\w+\[|\]\(|https?:\/\//i.test(source)) {
    return <MarkedSegment source={source} offset={offset} mode={mode} />;
  }
  return <span data-src-start={offset}>{source}</span>;
}

function isBullet(line: string) {
  return /^[-*] /.test(line) && !isLiteralListLine(line);
}

export function NoteMarkup({ source, mode, onToggleCheckbox }: { source: string; mode: Mode; onToggleCheckbox?: (offset: number) => void }) {
  const parts = source.split(/(\r\n|\r|\n)/);
  const blocks: ReactNode[] = [];
  let listStart = 0;
  let items: ReactNode[] = [];
  let offset = 0;

  for (let i = 0; i < parts.length; i += 2) {
    const line = parts[i];
    const newline = parts[i + 1];
    if (mode === "note" && isBullet(line)) {
      if (!items.length) listStart = offset;
      const lineStart = offset;
      const checkbox = line.startsWith("- [ ] ");
      const prefix = checkbox ? 6 : 2;
      const label = inline(line.slice(prefix), offset + prefix, mode);
      items.push(<li key={offset}>{checkbox
        ? <><input
          className="note-checklist-box"
          type="checkbox"
          aria-label={toPlainText(line.slice(prefix))}
          checked={false}
          readOnly
          disabled={!onToggleCheckbox}
          onClick={event => {
            if (event.detail <= 1) onToggleCheckbox?.(lineStart);
          }}
        />{label}</>
        : label}</li>);
      if (!isBullet(parts[i + 2] ?? "")) {
        blocks.push(<ul key={listStart} style={{ margin: 0, paddingInlineStart: "1.5em" }}>{items}</ul>);
        items = [];
      }
    } else {
      blocks.push(<Fragment key={offset}>
        {mode === "note" && isLiteralListLine(line)
          ? <span data-src-start={offset}>{line}</span>
          : inline(line, offset, mode)}
        {newline && (mode === "title" || !isBullet(parts[i + 2])) &&
          <span data-src-start={offset + line.length}>{newline}</span>}
      </Fragment>);
    }
    offset += line.length + (newline?.length ?? 0);
  }
  return mode === "title" ? <>{blocks}</> : <div className="note-markup" style={{ whiteSpace: "pre-wrap" }}>{blocks}</div>;
}

// INPUT: Stored Note Markup and its display mode
// OUTPUT: Styled note blocks or inline title text
// EFFECT: Maps rendered text to positions in the stored source
import "./NoteMarkup.css";
import { useTranslation } from "react-i18next";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { isLiteralListLine, lastExplanationLine, toPlainText } from "../app/noteMarkup";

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

function ExplainedLine({ children, explanation, open, toggle }: {
  children: ReactNode;
  explanation: ReactNode;
  open: boolean;
  toggle: () => void;
}) {
  const { t } = useTranslation();
  return <>
    <div className="note-explained-line" onClick={event => {
      if (event.detail > 1 || (event.target as Element).closest("button, a, input")) return;
      if (window.matchMedia("(hover: hover) and (pointer: fine)").matches || window.getSelection()?.toString()) return;
      toggle();
    }}>
      {children}
      <button type="button" aria-label={t("note.explanation")} aria-expanded={open}
        onClick={toggle} />
    </div>
    {open && <div className="note-explanation">{explanation}</div>}
  </>;
}

function isBullet(line: string) {
  return /^[-*] /.test(line) && !isLiteralListLine(line);
}

export function NoteMarkup({ source, mode, onToggleCheckbox, foldExplanations = true }: {
  source: string;
  mode: Mode;
  onToggleCheckbox?: (offset: number) => void;
  foldExplanations?: boolean;
}) {
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const counts = new Map<string, number>();
  function toggle(key: string) {
    setOpen(previous => {
      const next = new Set(previous);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  const parts = source.split(/(\r\n|\r|\n)/);
  const blocks: ReactNode[] = [];
  let listStart = 0;
  let items: ReactNode[] = [];
  let offset = 0;

  for (let i = 0; i < parts.length; i += 2) {
    const line = parts[i];
    const lineStart = offset;
    const bullet = mode === "note" && isBullet(line);
    const checkbox = bullet && line.startsWith("- [ ] ");
    const prefix = checkbox ? 6 : bullet ? 2 : 0;
    const text = line.slice(prefix);
    let content = mode === "note" && isLiteralListLine(line)
      ? <span data-src-start={offset}>{line}</span>
      : inline(text, offset + prefix, mode);
    if (checkbox) {
      content = <><input
        className="note-checklist-box"
        type="checkbox"
        aria-label={toPlainText(text)}
        checked={false}
        readOnly
        disabled={!onToggleCheckbox}
        onClick={event => {
          if (event.detail <= 1) onToggleCheckbox?.(lineStart);
        }}
      />{content}</>;
    }

    offset += line.length;
    const last = mode === "note" && foldExplanations ? lastExplanationLine(parts, i, text) : i;
    const explained = last > i;
    if (explained) {
      const explanation: ReactNode[] = [];
      while (i < last) {
        const separator = parts[i + 1];
        if (explanation.length) explanation.push(<span key={offset} data-src-start={offset}>{separator}</span>);
        offset += separator.length;
        i += 2;
        if (parts[i] !== ">") {
          explanation.push(<Fragment key={offset}>{inline(parts[i].slice(2), offset + 2, mode)}</Fragment>);
        }
        offset += parts[i].length;
      }
      const group = source.slice(lineStart, offset);
      const count = counts.get(group) ?? 0;
      counts.set(group, count + 1);
      const key = count + ":" + group;
      content = <ExplainedLine explanation={explanation} open={open.has(key)} toggle={() => toggle(key)}>
        {content}
      </ExplainedLine>;
    }
    const newline = parts[i + 1];
    if (bullet) {
      if (!items.length) listStart = lineStart;
      items.push(<li key={lineStart}>{content}</li>);
      if (!isBullet(parts[i + 2] ?? "")) {
        blocks.push(<ul key={listStart} style={{ margin: 0, paddingInlineStart: "1.5em" }}>{items}</ul>);
        items = [];
      }
    } else {
      blocks.push(<Fragment key={lineStart}>
        {content}
        {!explained && newline && (mode === "title" || !isBullet(parts[i + 2])) &&
          <span data-src-start={offset}>{newline}</span>}
      </Fragment>);
    }
    offset += newline?.length ?? 0;
  }
  return mode === "title" ? <>{blocks}</> : <div className="note-markup" style={{ whiteSpace: "pre-wrap" }}>{blocks}</div>;
}

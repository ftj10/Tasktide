// INPUT: Note Markup source from a task or reminder
// OUTPUT: Plain text for surfaces that cannot display styling
// EFFECT: Preserves the stored source
export const NOTE_COLORS = ["red", "orange", "green", "blue", "purple", "gray"] as const;

export function isNoteColor(name: string) {
  return NOTE_COLORS.some(color => color === name);
}

export function isLiteralListLine(line: string): boolean {
  return /^[-*] \[[xX]\] /.test(line) || /^(?:(?:-\s*){3,}|(?:\*\s*){3,})$/.test(line);
}

export function toPlainText(source: string): string {
  return source.split(/(\r\n|\n)/).map((line) => {
    if (isLiteralListLine(line)) return line;
    return stripInline(line.replace(/^[-*] (?:\[ \] )?/, ""));
  }).join("");
}

function stripInline(source: string): string {
  const tokens = /(!?)\[([^\]\n]*)\]\(((?:[^()\n]|\([^()\n]*\))*)\)|:([\w-]+)\[([^\]\n]*)\]|(\*\*|~~|\*)(?!\s)(.+?)(?<!\s)\6/g;
  return source.replace(tokens, (literal, image, label, url, color, content, marker, styled) => {
    if (marker) return stripInline(styled);
    if (color) return isNoteColor(color) ? stripInline(content) : literal;
    return !image && /^(?:https?:\/\/|mailto:)/i.test(url) ? stripInline(label) : literal;
  });
}

export function removeChecklistLine(source: string, offset: number): string {
  if (offset < 0 || offset > source.length) return source;
  const start = Math.max(source.lastIndexOf("\r", offset - 1), source.lastIndexOf("\n", offset - 1)) + 1;
  if (!/^[-*] \[ \] /.test(source.slice(start))) return source;
  const rest = source.slice(start);
  const newline = /\r\n|[\r\n]/.exec(rest);
  if (!newline) return source.slice(0, start).replace(/(?:\r\n|[\r\n])$/, "");
  return source.slice(0, start) + rest.slice(newline.index + newline[0].length);
}

export function wrapSelection(source: string, start: number, end: number, marker: string) {
  return {
    text: source.slice(0, start) + marker + source.slice(start, end) + marker + source.slice(end),
    selectionStart: start + marker.length,
    selectionEnd: end + marker.length,
  };
}

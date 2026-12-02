// INPUT: Note Markup source from a task or reminder
// OUTPUT: Plain text for surfaces that cannot display styling
// EFFECT: Preserves the stored source
const colors = new Set(['red', 'orange', 'green', 'blue', 'purple', 'gray']);

function stripNoteMarkup(source) {
  return source.split(/(\r\n|\n)/).map((line) => {
    if (/^[-*] \[[xX]\] /.test(line) || /^(?:(?:-\s*){3,}|(?:\*\s*){3,})$/.test(line)) return line;
    return stripInline(line.replace(/^[-*] (?:\[ \] )?/, ""));
  }).join("");
}

function stripInline(source) {
  const tokens = /(!?)\[([^\]\n]*)\]\(((?:[^()\n]|\([^()\n]*\))*)\)|:([\w-]+)\[([^\]\n]*)\]|(\*\*|~~|\*)(?!\s)(.+?)(?<!\s)\6/g;
  return source.replace(tokens, (literal, image, label, url, color, content, marker, styled) => {
    if (marker) return stripInline(styled);
    if (color) return colors.has(color) ? stripInline(content) : literal;
    return !image && /^(?:https?:\/\/|mailto:)/i.test(url) ? stripInline(label) : literal;
  });
}

module.exports = { stripNoteMarkup };

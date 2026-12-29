export function jsonEnd(text: string, start: number) {
  const open = text[start], close = open === "[" ? "]" : "}";
  let depth = 0, quoted = false;
  for (let i = start; i < text.length; i++) {
    const sign = text[i];
    if (quoted) {
      if (sign === "\\") i++;
      else if (sign === '"') quoted = false;
    } else if (sign === '"') quoted = true;
    else if (sign === open) depth++;
    else if (sign === close && --depth === 0) return i + 1;
  }
  return -1;
}

type Parser = typeof import("./NoteMarkupParser");
export let parser: Parser | undefined;
let loading: Promise<Parser | undefined> | undefined;

export function loadNoteMarkupParser() {
  return loading ??= import("./NoteMarkupParser").then(module => (parser = module), () => {
    loading = undefined;
    return undefined;
  });
}


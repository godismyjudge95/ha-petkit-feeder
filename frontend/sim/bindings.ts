// Every event binding in the card's templates (`@click=${…}` and the like),
// read from src/. sim/buttons.ts fails when one has no scenario.
import { Glob } from "bun";

export interface Binding {
  /** "setup-sheet.ts @click this._back": file, event, and the handler as written. */
  key: string;
  line: number;
}

/** The text of the handler: from `${` to its closing `}`, whitespace collapsed. */
function handlerAt(source: string, start: number): string {
  let depth = 1;
  let i = start;
  while (depth && i < source.length) {
    const c = source[i++];
    if (c === "{") depth++;
    else if (c === "}") depth--;
  }
  return source.slice(start, i - 1).replace(/\s+/g, " ").trim();
}

export async function bindings(srcDir: string): Promise<Binding[]> {
  const out: Binding[] = [];
  for await (const file of new Glob("*.ts").scan(srcDir)) {
    const source = await Bun.file(`${srcDir}/${file}`).text();
    const seen = new Map<string, number>();
    for (const m of source.matchAll(/@([a-z]+)=\$\{/g)) {
      const handler = handlerAt(source, m.index! + m[0].length);
      const line = source.slice(0, m.index).split("\n").length;
      let key = `${file} @${m[1]} ${handler}`;
      // The same handler on two controls: the second is "#2", in source order.
      const n = (seen.get(key) ?? 0) + 1;
      seen.set(key, n);
      if (n > 1) key += ` #${n}`;
      out.push({ key, line });
    }
  }
  return out.sort((a, b) => a.key.localeCompare(b.key));
}

if (import.meta.main) {
  for (const b of await bindings(`${import.meta.dir}/../src`)) console.log(`${b.key}  (line ${b.line})`);
}

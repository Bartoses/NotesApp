"use client";
// Apple Notes import. Apple Notes has no bulk text export, so we accept the
// common routes: files from the free "Exporter" Mac app or an iOS Shortcut
// (.txt / .md / .html), or one big paste with notes separated by lines of ---.

export interface ImportedNote {
  title: string;
  body: string;
  createdAt?: number;
}

function htmlToText(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
  doc.querySelectorAll("p, div, li, h1, h2, h3, h4, tr").forEach((el) => el.append("\n"));
  doc.querySelectorAll("li").forEach((li) => li.prepend("- "));
  return (doc.body.textContent ?? "").replace(/\n{3,}/g, "\n\n").trim();
}

function stripFrontMatter(md: string): { body: string; created?: number; title?: string } {
  const m = md.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) return { body: md };
  const fm = m[1];
  const created = fm.match(/^(?:created|date)[^:]*:\s*(.+)$/im)?.[1];
  const title = fm.match(/^title:\s*(.+)$/im)?.[1]?.replace(/^["']|["']$/g, "");
  const t = created ? Date.parse(created.trim()) : NaN;
  return { body: md.slice(m[0].length), created: isNaN(t) ? undefined : t, title };
}

export async function readFiles(files: FileList | File[]): Promise<ImportedNote[]> {
  const out: ImportedNote[] = [];
  for (const f of Array.from(files)) {
    const name = f.name.replace(/\.(txt|md|markdown|html?|rtf)$/i, "");
    if (/\.(png|jpe?g|gif|heic|pdf)$/i.test(f.name)) continue;
    const raw = await f.text();
    let body = raw;
    let created: number | undefined = f.lastModified || undefined;
    let title = name;
    if (/\.html?$/i.test(f.name)) body = htmlToText(raw);
    else if (/\.(md|markdown)$/i.test(f.name)) {
      const fm = stripFrontMatter(raw);
      body = fm.body;
      created = fm.created ?? created;
      title = fm.title ?? title;
    }
    if (body.trim()) out.push({ title, body: body.trim(), createdAt: created });
  }
  return out;
}

export function splitPaste(text: string): ImportedNote[] {
  return text
    .split(/\n\s*-{3,}\s*\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((body) => ({ title: body.split("\n")[0].slice(0, 60), body }));
}

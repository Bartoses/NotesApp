// Shared between the server and the screens: what Ask can send back besides words.
export interface DriveFile {
  id: string;
  name: string;
  link: string;
}
/** A document SB wrote. Nothing reaches Drive until the user approves it. */
export interface DriveDraft {
  account: string;
  title: string;
  body: string; // Markdown
  replace?: { id: string; name: string; version: string }; // a document SB made earlier
}
export type AskEvent = { status: string } | { file: DriveFile } | { draft: DriveDraft };

/** Events travel between these marks inside the streamed answer. */
export const MARK = "\u001e";

/** Splits what has arrived so far into the answer and the events in it. */
export function readStream(raw: string): { text: string; events: AskEvent[] } {
  const parts = raw.split(MARK);
  const events: AskEvent[] = [];
  let text = "";
  parts.forEach((p, i) => {
    if (i % 2 === 0) text += p;
    else if (i < parts.length - 1) events.push(JSON.parse(p) as AskEvent); // the last one may still be arriving
  });
  return { text, events };
}

const LINK = /https:\/\/(?:docs|drive)\.google\.com\/[^\s)>\]"']+/g;
/** The IDs of files linked in some text. */
export function linkedFiles(text: string): string[] {
  return [...text.matchAll(LINK)].flatMap(([url]) => url.match(/\/d\/([\w-]{20,})/)?.[1] ?? url.match(/[?&]id=([\w-]{20,})/)?.[1] ?? []);
}

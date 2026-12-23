import { Fragment, type ReactNode } from "react";

// Shows the AI's simple formatting (headings, lists, bold) as real elements.
// It only ever creates text, never HTML or clickable links: answers can quote emails written by strangers.

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^\s*][^*]*\*)/g).map((s, i) => {
    if (/^(\*\*|__)[\s\S]+\1$/.test(s)) return <strong key={i}>{s.slice(2, -2)}</strong>;
    if (/^`[^`]+`$/.test(s)) return <code key={i}>{s.slice(1, -1)}</code>;
    if (/^\*[^*]+\*$/.test(s)) return <em key={i}>{s.slice(1, -1)}</em>;
    return <Fragment key={i}>{s}</Fragment>;
  });
}

interface Li {
  indent: number;
  num: number | null;
  text: string;
}

function list(items: Li[], key: number): ReactNode {
  const base = items[0].indent;
  const rows: { item: Li; kids: Li[] }[] = [];
  for (const it of items) {
    if (it.indent > base + 1 && rows.length) rows[rows.length - 1].kids.push(it);
    else rows.push({ item: it, kids: [] });
  }
  const lis = rows.map((r, i) => (
    <li key={i}>
      {inline(r.item.text)}
      {r.kids.length > 0 && list(r.kids, 0)}
    </li>
  ));
  return items[0].num === null ? <ul key={key}>{lis}</ul> : <ol key={key} start={items[0].num}>{lis}</ol>;
}

export function RichText({ text }: { text: string }) {
  const out: ReactNode[] = [];
  let para: string[] = [];
  let items: Li[] = [];
  const flush = () => {
    if (para.length) out.push(<p key={out.length}>{para.map((l, i) => <Fragment key={i}>{i > 0 && <br />}{inline(l)}</Fragment>)}</p>);
    if (items.length) out.push(list(items, out.length));
    para = [];
    items = [];
  };
  for (const raw of text.split("\n")) {
    const line = raw.replace(/\t/g, "    ").trimEnd();
    const li = line.match(/^( *)(?:[-*•]|(\d+)[.)])\s+(.*)$/);
    const head = line.match(/^\s*#{1,6}\s+(.*?)\s*#*$/) ?? line.match(/^\s*\*\*([^*]+)\*\*:?$/); // a line that is all bold is a heading too
    if (!line.trim()) {
      if (para.length) flush(); // blank lines between list items don't split the list
    } else if (/^\s*([-*_])(\s*\1){2,}$/.test(line)) {
      flush();
    } else if (head) {
      flush();
      out.push(<h3 key={out.length}>{inline(head[1].replace(/\*\*/g, "").replace(/:$/, ""))}</h3>);
    } else if (li) {
      if (para.length) flush();
      const it = { indent: li[1].length, num: li[2] ? Number(li[2]) : null, text: li[3].replace(/^\[ \]\s*/, "") };
      if (items.length && it.indent <= items[0].indent && (it.num === null) !== (items[0].num === null)) flush();
      items.push(it);
    } else if (items.length && raw.startsWith(" ")) {
      items[items.length - 1].text += ` ${line.trim()}`;
    } else {
      if (items.length) flush();
      para.push(line.trim());
    }
  }
  flush();
  return <div className="rich">{out}</div>;
}

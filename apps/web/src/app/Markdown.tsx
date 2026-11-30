import type { ReactNode } from "react";

/** Renders the subset of Markdown Scout's brief uses. Builds React nodes only: no innerHTML, so a hostile source title can't inject markup. */
function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\[([^\]]+)\]\((?:<(https?:\/\/[^<>\s]+)>|(https?:\/\/[^)\s]+))\)|\*\*([^*]+)\*\*|_([^_]+)_|`([^`]+)`/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const k = `${key}-${i++}`;
    if (m[1] && (m[2] || m[3])) out.push(<a key={k} href={m[2] || m[3]} target="_blank" rel="noreferrer">{m[1]}</a>);
    else if (m[4]) out.push(<strong key={k}>{m[4]}</strong>);
    else if (m[5]) out.push(<em key={k}>{m[5]}</em>);
    else if (m[6]) out.push(<code key={k}>{m[6]}</code>);
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Markdown({ source }: { source: string }) {
  const blocks: ReactNode[] = [];
  const lines = source.split("\n");
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (!list) return;
    const items = list.items.map((it, i) => <li key={i}>{inline(it, `li${blocks.length}-${i}`)}</li>);
    blocks.push(list.ordered ? <ol key={blocks.length}>{items}</ol> : <ul key={blocks.length}>{items}</ul>);
    list = null;
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const ul = line.match(/^- (.*)$/);
    const ol = line.match(/^\d+\. (.*)$/);
    if (ul || ol) {
      const ordered = !!ol;
      if (!list || list.ordered !== ordered) {
        flush();
        list = { ordered, items: [] };
      }
      list.items.push((ul ?? ol)![1]!);
      continue;
    }
    flush();
    if (!line) continue;
    const k = blocks.length;
    if (line.startsWith("### ")) blocks.push(<h4 key={k}>{inline(line.slice(4), `h${k}`)}</h4>);
    else if (line.startsWith("## ")) blocks.push(<h3 key={k}>{inline(line.slice(3), `h${k}`)}</h3>);
    else if (line.startsWith("# ")) blocks.push(<h2 key={k}>{inline(line.slice(2), `h${k}`)}</h2>);
    else if (line.startsWith("> ")) blocks.push(<blockquote key={k}>{inline(line.slice(2), `q${k}`)}</blockquote>);
    else blocks.push(<p key={k}>{inline(line, `p${k}`)}</p>);
  }
  flush();
  return <div className="md">{blocks}</div>;
}

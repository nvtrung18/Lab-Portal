import type { ReactNode } from 'react';

/**
 * Renders the small markdown subset produced by the assistant's grounded answers
 * (`### heading`, nested `- ` lists, `**bold**`, `_italic_`, `> ` quotes). Everything is
 * emitted as React text nodes, so markup inside the data can never become HTML.
 * Anything that does not look like that subset (chat text, JSON drafts) stays plain text.
 */
const STRUCTURED = /^(### |- \*\*|\*\*|- _)/;

export function isStructuredAnswer(text: string) {
  return STRUCTURED.test(text);
}

/** Plain-text version for copying: the same content without markdown markers. */
export function answerToPlainText(text: string) {
  if (!isStructuredAnswer(text)) return text;
  return text
    .split('\n')
    .map((line) => line.replace(/^#{1,6} /, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/(^|\s)_(.+?)_(?=\s|$|[.,;:])/g, '$1$2'))
    .join('\n');
}

type Block =
  | { kind: 'heading'; text: string }
  | { kind: 'list'; items: ListItem[] }
  | { kind: 'quote'; lines: string[] }
  | { kind: 'paragraph'; text: string };

interface ListItem {
  text: string;
  children: ListItem[];
}

function inline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /\*\*(.+?)\*\*|(?:^|(?<=\s))_(.+?)_(?=\s|$|[.,;:])/g;
  let last = 0;
  let key = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > last) nodes.push(text.slice(last, index));
    if (match[1] !== undefined) {
      nodes.push(<strong className="font-semibold text-slate-950 dark:text-white" key={key++}>{match[1]}</strong>);
    } else {
      nodes.push(<em className="text-slate-500 dark:text-slate-400" key={key++}>{match[2]}</em>);
    }
    last = index + match[0].length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

function parse(text: string): Block[] {
  const blocks: Block[] = [];
  // Stack of the open list items; stack[depth] is the list item at that indentation.
  let stack: ListItem[] = [];
  let currentList: ListItem[] | null = null;

  for (const raw of text.split('\n')) {
    const line = raw.replace(/\s+$/, '');
    const bullet = /^(\s*)- (.*)$/.exec(line);
    if (bullet) {
      const depth = Math.floor(bullet[1].length / 2);
      const item: ListItem = { text: bullet[2], children: [] };
      if (!currentList) {
        currentList = [];
        blocks.push({ kind: 'list', items: currentList });
        stack = [];
      }
      const level = Math.min(depth, stack.length);
      stack = stack.slice(0, level);
      (level === 0 ? currentList : stack[level - 1].children).push(item);
      stack.push(item);
      continue;
    }
    currentList = null;
    stack = [];
    if (!line.trim()) continue;
    const heading = /^#{1,6} (.*)$/.exec(line);
    if (heading) {
      blocks.push({ kind: 'heading', text: heading[1] });
    } else if (line.startsWith('>')) {
      const content = line.replace(/^>\s?/, '');
      const previous = blocks[blocks.length - 1];
      if (previous?.kind === 'quote') previous.lines.push(content);
      else blocks.push({ kind: 'quote', lines: [content] });
    } else {
      blocks.push({ kind: 'paragraph', text: line });
    }
  }
  return blocks;
}

function List({ items, nested = false }: { items: ListItem[]; nested?: boolean }) {
  return (
    <ul className={`space-y-1.5 ${nested ? 'mt-1.5 border-l border-slate-200 pl-4 dark:border-slate-700' : ''}`}>
      {items.map((item, index) => (
        <li className="flex gap-2" key={index}>
          <span aria-hidden="true" className="mt-2.5 h-1 w-1 shrink-0 rounded-full bg-slate-400" />
          <div className="min-w-0 flex-1">
            <span className="break-words">{inline(item.text)}</span>
            {item.children.length ? <List items={item.children} nested /> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function AssistantMarkdown({ text }: { text: string }) {
  if (!isStructuredAnswer(text)) {
    return <p className="whitespace-pre-wrap break-words text-sm leading-7 text-slate-700 dark:text-slate-200">{text}</p>;
  }
  return (
    <div className="space-y-3 text-sm leading-6 text-slate-700 dark:text-slate-200">
      {parse(text).map((block, index) => {
        if (block.kind === 'heading') {
          return <h3 className="pt-1 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400" key={index}>{inline(block.text)}</h3>;
        }
        if (block.kind === 'list') return <List items={block.items} key={index} />;
        if (block.kind === 'quote') {
          return (
            <blockquote className="whitespace-pre-wrap break-words border-l-2 border-slate-300 bg-white/60 py-1 pl-3 text-slate-600 dark:border-slate-600 dark:bg-slate-900/40 dark:text-slate-300" key={index}>
              {block.lines.join('\n')}
            </blockquote>
          );
        }
        return <p className="break-words" key={index}>{inline(block.text)}</p>;
      })}
    </div>
  );
}

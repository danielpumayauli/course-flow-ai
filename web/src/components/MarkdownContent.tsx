import type { ReactNode } from 'react';
import { ArchitectureFlowDiagram } from './ArchitectureFlowDiagram';

interface MarkdownContentProps {
  content: string;
}

// Renders Markdown with React elements only (no dangerouslySetInnerHTML).
export function MarkdownContent({ content }: MarkdownContentProps) {
  const blocks = parseBlocks(content);

  return (
    <div className="space-y-3 text-sm leading-relaxed text-slate-300">
      {blocks.map((block, idx) => {
        switch (block.type) {
          case 'heading':
            if (block.level <= 2) {
              return (
                <h2
                  key={idx}
                  className="pt-2 text-base font-bold text-white first:pt-0"
                >
                  {renderInline(block.text)}
                </h2>
              );
            }
            if (block.level === 3) {
              return (
                <h3
                  key={idx}
                  className="pt-2 font-heading text-sm font-bold text-ed-cyan first:pt-0"
                >
                  {renderInline(block.text)}
                </h3>
              );
            }
            return (
              <h4
                key={idx}
                className="pt-1 font-heading text-sm font-bold text-white first:pt-0"
              >
                {renderInline(block.text)}
              </h4>
            );

          case 'ul':
            return (
              <ul key={idx} className="list-disc space-y-1.5 pl-5 text-ed-text">
                {block.items.map((item, i) => (
                  <li key={i} className="marker:text-ed-blue">
                    {renderInline(item)}
                  </li>
                ))}
              </ul>
            );

          case 'ol':
            return (
              <ol key={idx} className="list-decimal space-y-1.5 pl-5 text-ed-text">
                {block.items.map((item, i) => (
                  <li key={i} className="marker:font-bold marker:text-ed-blue">
                    {renderInline(item)}
                  </li>
                ))}
              </ol>
            );

          case 'code':
            if (block.lang.toLowerCase() === 'mermaid') {
              return <ArchitectureFlowDiagram key={idx} />;
            }
            return (
              <pre
                key={idx}
                className="overflow-x-auto rounded-md border border-ed-border bg-[#12191F] p-3 font-mono text-xs text-ed-cyan"
              >
                <code>{block.code}</code>
              </pre>
            );

          case 'blockquote':
            return (
              <blockquote
                key={idx}
                className="border-l-2 border-ed-blue bg-ed-surface/60 px-3.5 py-2 italic text-ed-muted"
              >
                {renderInline(block.text)}
              </blockquote>
            );

          case 'hr':
            return <hr key={idx} className="my-4 border-ed-border" />;

          case 'image':
            return (
              <figure key={idx} className="my-4 overflow-hidden rounded-lg border border-ed-border bg-ed-base/60">
                <img
                  src={block.src.startsWith('/') || block.src.startsWith('http') ? block.src : `/${block.src}`}
                  alt={block.alt}
                  className="block h-auto w-full"
                  loading="lazy"
                />
              </figure>
            );

          case 'table':
            return (
              <div
                key={idx}
                className="overflow-x-auto rounded-md border border-ed-border bg-ed-surface/60"
              >
                <table className="w-full text-left text-[13px]">
                  <thead className="border-b border-ed-border bg-ed-topbar text-ed-muted">
                    <tr>
                      {block.headers.map((h, i) => (
                        <th key={i} className="px-4 py-2.5 font-bold">
                          {renderInline(h)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ed-border text-ed-text">
                    {block.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-ed-elevated/40">
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="px-4 py-2.5 align-top">
                            {renderInline(cell)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );

          case 'paragraph':
          default:
            return (
              <p key={idx} className="text-ed-text">
                {renderInline(block.text)}
              </p>
            );
        }
      })}
    </div>
  );
}

type Block =
  | { type: 'heading'; level: number; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'code'; lang: string; code: string }
  | { type: 'blockquote'; text: string }
  | { type: 'hr' }
  | { type: 'image'; alt: string; src: string }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'paragraph'; text: string };

function parseBlocks(raw: string): Block[] {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed === '') {
      i++;
      continue;
    }

    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push({ type: 'code', lang, code: codeLines.join('\n') });
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length,
        text: headingMatch[2],
      });
      i++;
      continue;
    }

    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push({ type: 'blockquote', text: quoteLines.join(' ') });
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    const imgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imgMatch) {
      blocks.push({ type: 'image', alt: imgMatch[1], src: imgMatch[2].trim() });
      i++;
      continue;
    }

    if (
      trimmed.startsWith('|') &&
      i + 1 < lines.length &&
      /^\|[\s:|-]+\|?$/.test(lines[i + 1].trim())
    ) {
      const splitRow = (rowLine: string) =>
        rowLine
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());

      const headers = splitRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(splitRow(lines[i]));
        i++;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i].trim();
      if (
        cur === '' ||
        cur.startsWith('```') ||
        cur.startsWith('>') ||
        /^(#{1,6})\s+/.test(cur) ||
        /^[-*+]\s+/.test(cur) ||
        /^\d+\.\s+/.test(cur)
      ) {
        break;
      }
      paraLines.push(cur);
      i++;
    }
    blocks.push({ type: 'paragraph', text: paraLines.join(' ') });
  }

  return blocks;
}

function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      const inner = token.slice(2, -2);
      nodes.push(
        <strong key={key++} className="font-semibold text-white">
          {renderInlineCodeOnly(inner)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={key++}
          className="rounded bg-ed-elevated px-1.5 py-0.5 font-mono text-[12px] text-ed-cyan ring-1 ring-ed-border"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={key++} className="italic text-slate-200">
          {token.slice(1, -1)}
        </em>
      );
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

function renderInlineCodeOnly(text: string): ReactNode[] {
  const parts = text.split(/(`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-ed-elevated px-1.5 py-0.5 font-mono text-[12px] text-ed-cyan ring-1 ring-ed-border"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

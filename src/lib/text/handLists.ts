interface ParsedHandItem {
  indent: number;
  kind: 'ordered' | 'bullet';
  marker: string;
  text: string;
}

const INDENTED_ITEM_RE = /^([ \t]+)(?:([0-9\u0660-\u0669\u06F0-\u06F9]+|[a-zA-Z]{1,3}|[ivxlcdmIVXLCDM]{1,5})([.)])|([-+]))\s+(.*)$/;
const TOP_ITEM_RE = /^(?:([0-9\u0660-\u0669\u06F0-\u06F9]+)[.)]|([-+]))\s+(.*)$/;
const LATEX_ENV_LINE_RE = /^\s*\\(?:begin|end)\{/;

function measureIndent(whitespace: string): number {
  let cols = 0;
  for (const ch of whitespace) {
    cols += ch === '\t' ? 4 : 1;
  }
  return cols;
}

function parseHandLine(line: string): ParsedHandItem | null {
  const indented = line.match(INDENTED_ITEM_RE);
  if (indented) {
    const indent = measureIndent(indented[1]);
    if (indented[2]) {
      const delimiter = indented[3] || '.';
      return {
        indent,
        kind: 'ordered',
        marker: `${indented[2]}${delimiter}`,
        text: indented[5],
      };
    }
    return {
      indent,
      kind: 'bullet',
      marker: '•',
      text: indented[5],
    };
  }

  const top = line.match(TOP_ITEM_RE);
  if (top) {
    if (top[1]) {
      return { indent: 0, kind: 'ordered', marker: `${top[1]}.`, text: top[3] };
    }
    return { indent: 0, kind: 'bullet', marker: '•', text: top[3] };
  }

  return null;
}

export function nestHandTypedLists(source: string): string {
  if (!source) return source;
  const lines = source.split('\n');
  if (!lines.some(line => INDENTED_ITEM_RE.test(line))) {
    return source;
  }

  const out: string[] = [];
  const stack: Array<{ indent: number; kind: 'ordered' | 'bullet' }> = [];

  const closeTo = (targetIndent: number) => {
    while (stack.length > 0 && stack[stack.length - 1].indent > targetIndent) {
      const top = stack.pop()!;
      out.push(top.kind === 'ordered' ? '\\end{enumerate}' : '\\end{itemize}');
    }
  };

  const closeAll = () => {
    while (stack.length > 0) {
      const top = stack.pop()!;
      out.push(top.kind === 'ordered' ? '\\end{enumerate}' : '\\end{itemize}');
    }
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (LATEX_ENV_LINE_RE.test(line)) {
      closeAll();
      out.push(line);
      continue;
    }

    const parsed = parseHandLine(line);
    if (!parsed) {
      if (line.trim() === '') {
        closeAll();
      }
      out.push(line);
      continue;
    }

    const nextLine = lines[i + 1];
    const nextParsed = nextLine ? parseHandLine(nextLine) : null;
    const startsNestedBlock = parsed.indent === 0 && stack.length === 0 && nextParsed && nextParsed.indent > 0;

    if (parsed.indent === 0 && stack.length === 0 && !startsNestedBlock) {
      out.push(line);
      continue;
    }

    if (stack.length === 0 || parsed.indent > stack[stack.length - 1].indent) {
      stack.push({ indent: parsed.indent, kind: parsed.kind });
      out.push(parsed.kind === 'ordered' ? '\\begin{enumerate}' : '\\begin{itemize}');
    } else if (parsed.indent < stack[stack.length - 1].indent) {
      closeTo(parsed.indent);
      if (stack.length === 0 || parsed.indent > stack[stack.length - 1].indent) {
        stack.push({ indent: parsed.indent, kind: parsed.kind });
        out.push(parsed.kind === 'ordered' ? '\\begin{enumerate}' : '\\begin{itemize}');
      }
    }

    const itemPrefix = parsed.kind === 'ordered' ? `\\item[${parsed.marker}]` : '\\item';
    out.push(`${itemPrefix} ${parsed.text}`);
  }

  closeAll();
  return out.join('\n');
}

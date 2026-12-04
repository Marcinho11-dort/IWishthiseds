import type { ReactNode } from 'react'

function renderInlineTokens(text: string): ReactNode[] {
  const parts: ReactNode[] = []
  // Match **bold**, *italic* (single star without inner spaces at boundaries), `code`
  const regex = /(\*\*[^*]+\*\*|\*[^*\s][^*]*?\*|`[^`]+`)/g
  let last = 0
  let match: RegExpExecArray | null
  let k = 0
  while ((match = regex.exec(text)) !== null) {
    if (match.index > last) parts.push(text.slice(last, match.index))
    const token = match[0]
    if (token.startsWith('**')) {
      parts.push(
        <strong key={k++} style={{ color: 'var(--text-primary, #f8fafc)', fontWeight: 600 }}>
          {token.slice(2, -2)}
        </strong>,
      )
    } else if (token.startsWith('*')) {
      parts.push(
        <em key={k++} style={{ color: 'var(--text-primary, #e2e8f0)', fontStyle: 'italic' }}>
          {token.slice(1, -1)}
        </em>,
      )
    } else {
      parts.push(
        <code
          key={k++}
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '0.88em',
            padding: '1px 5px',
            borderRadius: 4,
            background: 'rgba(242, 240, 234, 0.1)',
          }}
        >
          {token.slice(1, -1)}
        </code>,
      )
    }
    last = match.index + token.length
  }
  if (last < text.length) parts.push(text.slice(last))
  return parts
}

/**
 * Clean safe Markdown renderer shared across AgroPulse AI and NURA Q&A.
 * Strips raw `**` / `*` / `#` syntax into real formatted blocks with zero HTML injection.
 */
export function FormattedMarkdown({
  text,
  compact = false,
}: {
  text: string
  compact?: boolean
}) {
  const cleanText = text.replace(/\r\n/g, '\n').trim()
  const lines = cleanText.split('\n')
  const blocks: ReactNode[] = []
  let i = 0

  while (i < lines.length) {
    const raw = lines[i]
    const trimmed = raw.trim()

    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      /^\|?[\s:-]+\|[\s|:-]+$/.test(lines[i + 1].trim())
    ) {
      const splitRow = (r: string) =>
        r
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim())

      const headers = splitRow(trimmed)
      i += 2
      const rows: string[][] = []
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        rows.push(splitRow(lines[i]))
        i++
      }
      blocks.push(
        <div key={`tbl-${i}`} className="ai-md-table-wrap">
          <table className="ai-md-table">
            <thead>
              <tr>
                {headers.map((h, hi) => (
                  <th key={hi}>{renderInlineTokens(h)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri}>
                  {headers.map((_, ci) => (
                    <td key={ci}>{renderInlineTokens(r[ci] ?? '')}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      )
      continue
    }

    if (!trimmed) {
      blocks.push(<div key={`sp-${i}`} style={{ height: compact ? 3 : 5 }} />)
      i++
      continue
    }

    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed)
    if (headingMatch) {
      blocks.push(
        <div
          key={`hd-${i}`}
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 600,
            fontSize: headingMatch[1].length <= 2 ? (compact ? '0.9rem' : '0.98rem') : '0.86rem',
            color: 'var(--text-primary, #f8fafc)',
            marginTop: compact ? 2 : 4,
          }}
        >
          {renderInlineTokens(headingMatch[2])}
        </div>,
      )
      i++
      continue
    }

    const bulletMatch = /^([-•*]|\d+[.)])\s+(.+)$/.exec(trimmed)
    if (bulletMatch) {
      const isOrdered = /^\d+[.)]$/.test(bulletMatch[1])
      blocks.push(
        <div
          key={`li-${i}`}
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: 6,
            paddingLeft: compact ? 4 : 8,
          }}
        >
          <span
            style={{
              color: '#38bdf8',
              fontWeight: 600,
              flexShrink: 0,
              minWidth: isOrdered ? 14 : 8,
            }}
          >
            {isOrdered ? bulletMatch[1] : '•'}
          </span>
          <span style={{ flex: 1 }}>{renderInlineTokens(bulletMatch[2])}</span>
        </div>,
      )
      i++
      continue
    }

    blocks.push(<div key={`ln-${i}`}>{renderInlineTokens(trimmed)}</div>)
    i++
  }

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: compact ? 4 : 5,
        wordBreak: 'break-word',
        overflowWrap: 'anywhere',
      }}
    >
      {blocks}
    </div>
  )
}

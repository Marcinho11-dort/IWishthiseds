export function parseSSE(chunk: string): { event: string; data: Record<string, unknown> }[] {
  const out: { event: string; data: Record<string, unknown> }[] = []
  for (const block of chunk.split('\n\n')) {
    if (!block.trim()) continue
    let event = 'message'
    let data = ''
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim()
      else if (line.startsWith('data:')) data += line.slice(5).trim()
    }
    try {
      out.push({ event, data: JSON.parse(data) })
    } catch {
      // ignore partial SSE block
    }
  }
  return out
}

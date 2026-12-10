export interface HeaderRow {
  name: string
  value: string
}

export function headerRows(headers: Record<string, string> | null | undefined): HeaderRow[] {
  return Object.entries(headers ?? {}).map(([name, value]) => ({ name, value }))
}

/** Rows without a name are dropped; the server validates names and reserved headers. */
export function headersFromRows(rows: HeaderRow[]): Record<string, string> {
  const headers: Record<string, string> = {}
  for (const row of rows) {
    const name = row.name.trim()
    if (name) headers[name] = row.value.trim()
  }
  return headers
}

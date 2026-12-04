/** Saves text the browser already holds as a CSV file. */
export function downloadCsv(filename: string, content: string) {
  // The byte order mark makes spreadsheet apps read the file as UTF-8, which Khmer and accents need.
  downloadFile(filename, new Blob(['﻿', content], { type: 'text/csv;charset=utf-8' }))
}

export function downloadFile(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const link = Object.assign(document.createElement('a'), { href: url, download: filename })
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

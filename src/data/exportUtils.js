export function sanitizeSpreadsheetCell(value) {
  const str = String(value ?? '')
  // Prefix formula-trigger characters so exported spreadsheets never evaluate formulas
  return /^[=+\-@\t\r]/.test(str) ? `'${str}` : str
}

export function extractExportHeadings(rows = []) {
  if (!Array.isArray(rows) || !rows.length) return []
  return Array.from(
    rows.reduce((set, row) => {
      if (row && typeof row === 'object') {
        Object.keys(row).forEach((key) => set.add(key))
      }
      return set
    }, new Set()),
  )
}

export function buildCsvContent(rows = []) {
  if (!Array.isArray(rows) || !rows.length) return ''
  const headings = extractExportHeadings(rows)
  const escape = (value) => `"${sanitizeSpreadsheetCell(value).replaceAll('"', '""')}"`
  return `\uFEFF${[headings, ...rows.map((row) => headings.map((h) => row?.[h] ?? ''))]
    .map((row) => row.map(escape).join(','))
    .join('\r\n')}`
}

export function buildExcelHtml(rows = [], charts = [], reportMeta = null) {
  if (!Array.isArray(rows) || !rows.length) return ''
  const headings = extractExportHeadings(rows)
  const escape = (value) =>
    sanitizeSpreadsheetCell(value)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')

  const generatedAt = new Date().toLocaleString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })

  const headerHtml = reportMeta
    ? `<table style="width:100%;border-collapse:collapse;margin-bottom:16px;font-family:Segoe UI,Arial,sans-serif;">
        <tr><td colspan="4" style="font-size:11px;font-weight:700;color:#8f1538;letter-spacing:1px;text-transform:uppercase;">Western Mindanao State University · Office of Student Affairs</td></tr>
        <tr><td colspan="4" style="font-size:18px;font-weight:700;color:#2f282c;padding:4px 0;">${escape(reportMeta.reportTitle || 'UNIDOS Institutional Report')}</td></tr>
        ${reportMeta.subtitle ? `<tr><td colspan="4" style="font-size:12px;color:#625e66;padding-bottom:8px;">${escape(reportMeta.subtitle)}</td></tr>` : ''}
        <tr>
          <td style="font-size:11px;color:#625e66;border-top:2px solid #8f1538;padding-top:6px;"><strong>Reporting Period:</strong> ${escape(reportMeta.periodLabel || 'All Records')}</td>
          <td style="font-size:11px;color:#625e66;border-top:2px solid #8f1538;padding-top:6px;"><strong>Academic Term:</strong> ${escape(reportMeta.academicTerm || 'Current Term')}</td>
          <td style="font-size:11px;color:#625e66;border-top:2px solid #8f1538;padding-top:6px;"><strong>Prepared By:</strong> ${escape(reportMeta.preparedBy || 'System Administrator')}</td>
          <td style="font-size:11px;color:#625e66;border-top:2px solid #8f1538;padding-top:6px;"><strong>Generated:</strong> ${escape(generatedAt)}</td>
        </tr>
      </table>`
    : ''

  const summaryHtml =
    Array.isArray(reportMeta?.summaryStats) && reportMeta.summaryStats.length > 0
      ? `<table style="width:100%;border-collapse:collapse;margin-bottom:18px;font-family:Segoe UI,Arial,sans-serif;">
          <tr>${reportMeta.summaryStats
            .map(
              (stat) =>
                `<td style="border:1px solid #e5dce0;padding:8px 10px;background:#fbf8f9;vertical-align:top;">
                  <div style="font-size:10px;text-transform:uppercase;color:#625e66;font-weight:700;">${escape(stat.label)}</div>
                  <div style="font-size:18px;font-weight:700;color:#4a0b1f;margin:2px 0;">${escape(stat.value)}</div>
                  ${stat.detail ? `<div style="font-size:11px;color:#625e66;">${escape(stat.detail)}</div>` : ''}
                </td>`,
            )
            .join('')}</tr>
        </table>`
      : ''

  const chartsHtml =
    Array.isArray(charts) && charts.length > 0
      ? `<table style="width:100%;border-collapse:collapse;margin-bottom:20px;font-family:Segoe UI,Arial,sans-serif;">${charts
          .filter((chart) => chart?.dataUrl)
          .map(
            (chart, idx) =>
              `<tr>
                <td style="width:36%;vertical-align:top;border:1px solid #e5dce0;padding:12px;background:#fbf8f9;">
                  <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#8f1538;">Figure ${idx + 1}</div>
                  <div style="font-size:14px;font-weight:700;color:#2f282c;margin:2px 0 6px;">${escape(chart.title || 'Chart')}</div>
                  ${chart.subtitle ? `<div style="font-size:11px;color:#625e66;margin-bottom:8px;">${escape(chart.subtitle)}</div>` : ''}
                  ${chart.summary ? `<div style="font-size:12px;font-weight:600;color:#4a0b1f;margin-bottom:6px;">${escape(chart.summary)}</div>` : ''}
                  ${
                    Array.isArray(chart.insights) && chart.insights.length > 0
                      ? `<ul style="margin:0;padding-left:16px;font-size:11px;color:#463e43;">${chart.insights
                          .map((line) => `<li style="margin-bottom:3px;">${escape(line)}</li>`)
                          .join('')}</ul>`
                      : ''
                  }
                </td>
                <td style="width:64%;vertical-align:middle;border:1px solid #e5dce0;padding:10px;background:#ffffff;text-align:center;">
                  <img alt="${escape(chart.title || 'Chart')}" src="${chart.dataUrl}" style="max-width:620px;height:auto;" />
                </td>
              </tr>`,
          )
          .join('')}</table>`
      : ''

  return `${headerHtml}${summaryHtml}${chartsHtml}<table style="width:100%;border-collapse:collapse;font-family:Segoe UI,Arial,sans-serif;"><thead><tr>${headings.map((h) => `<th style="background:#4a0b1f;color:#ffffff;padding:7px 9px;border:1px solid #e5dce0;text-align:left;font-size:12px;">${escape(h)}</th>`).join('')}</tr></thead><tbody>${rows
    .map((row) => `<tr>${headings.map((h) => `<td style="padding:6px 9px;border:1px solid #e5dce0;font-size:12px;">${escape(row?.[h] ?? '')}</td>`).join('')}</tr>`)
    .join('')}</tbody></table>`
}

export function downloadCsv(filename, rows) {
  const content = buildCsvContent(rows)
  if (!content) return false
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
  return true
}

export function downloadExcel(filename, rows, charts = [], reportMeta = null) {
  const html = buildExcelHtml(rows, charts, reportMeta)
  if (!html) return false
  const url = URL.createObjectURL(new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
  return true
}

async function svgMarkupToPngDataUrl(svgMarkup, width = 760, height = 260) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null
  return new Promise((resolve) => {
    const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(svgBlob)
    const img = new Image()
    img.onload = () => {
      try {
        const scale = 2
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(width * scale))
        canvas.height = Math.max(1, Math.round(height * scale))
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          URL.revokeObjectURL(url)
          resolve(null)
          return
        }
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        const pngUrl = canvas.toDataURL('image/png')
        URL.revokeObjectURL(url)
        resolve(pngUrl)
      } catch {
        URL.revokeObjectURL(url)
        resolve(null)
      }
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      resolve(null)
    }
    img.src = url
  })
}

export async function svgElementToPngDataUrl(svgElement) {
  if (!svgElement || typeof window === 'undefined') return null
  const clone = svgElement.cloneNode(true)
  const viewBox = (svgElement.getAttribute('viewBox') || '').trim().split(/\s+/).map(Number)
  const rect = svgElement.getBoundingClientRect()
  const width = viewBox[2] || Math.round(rect.width) || 680
  const height = viewBox[3] || Math.round(rect.height) || 240

  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  clone.setAttribute('width', String(width))
  clone.setAttribute('height', String(height))

  // Inline computed typography/stroke styles so serialized SVG renders identically
  const origTexts = svgElement.querySelectorAll('text')
  const cloneTexts = clone.querySelectorAll('text')
  origTexts.forEach((origNode, idx) => {
    const targetNode = cloneTexts[idx]
    if (!targetNode) return
    const cs = window.getComputedStyle(origNode)
    targetNode.setAttribute('font-family', cs.fontFamily || 'sans-serif')
    targetNode.setAttribute('font-size', cs.fontSize || '11px')
    targetNode.setAttribute('font-weight', cs.fontWeight || '500')
    if (cs.fill && cs.fill !== 'none') targetNode.setAttribute('fill', cs.fill)
  })

  const origCircles = svgElement.querySelectorAll('circle')
  const cloneCircles = clone.querySelectorAll('circle')
  origCircles.forEach((origNode, idx) => {
    const targetNode = cloneCircles[idx]
    if (!targetNode) return
    const cs = window.getComputedStyle(origNode)
    if (cs.stroke && cs.stroke !== 'none') targetNode.setAttribute('stroke', cs.stroke)
    if (cs.strokeWidth) targetNode.setAttribute('stroke-width', cs.strokeWidth)
    if (cs.fill) targetNode.setAttribute('fill', cs.fill)
  })

  const serialized = new XMLSerializer().serializeToString(clone)
  return svgMarkupToPngDataUrl(serialized, width, height)
}

export async function buildHorizontalBarsPngDataUrl(rows = []) {
  if (!Array.isArray(rows) || !rows.length) return null
  const sorted = [...rows].sort((a, b) => (b.value || 0) - (a.value || 0))
  const maxVal = Math.max(...sorted.map((r) => r.value || 0), 1)
  const totalVal = sorted.reduce((sum, r) => sum + (r.value || 0), 0)
  const palette = ['#8f1538', '#c08346', '#4a0b1f', '#18794e', '#b84b32', '#765029']
  const rowHeight = 32
  const paddingY = 16
  const width = 760
  const height = paddingY * 2 + sorted.length * rowHeight
  const labelWidth = 190
  const barAreaWidth = 440

  const escapeXml = (val) =>
    String(val ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')

  const barsSvg = sorted
    .map((row, idx) => {
      const y = paddingY + idx * rowHeight
      const pct = Math.round(((row.value || 0) / maxVal) * 100)
      const share = totalVal > 0 ? Math.round(((row.value || 0) / totalVal) * 100) : 0
      const barW = row.value > 0 ? Math.max(10, Math.round((pct / 100) * barAreaWidth)) : 0
      const color = palette[idx % palette.length]
      return `
        <text x="${labelWidth - 12}" y="${y + 18}" text-anchor="end" font-family="sans-serif" font-size="12" font-weight="600" fill="#2f282c">${escapeXml(row.label)}</text>
        <rect x="${labelWidth}" y="${y + 6}" width="${barAreaWidth}" height="16" rx="8" fill="#f3ecef" />
        ${barW > 0 ? `<rect x="${labelWidth}" y="${y + 6}" width="${barW}" height="16" rx="8" fill="${color}" />` : ''}
        <text x="${labelWidth + barAreaWidth + 14}" y="${y + 18}" font-family="sans-serif" font-size="12" font-weight="700" fill="#2f282c">${row.value} (${share}%)</text>
      `
    })
    .join('')

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${barsSvg}</svg>`
  return svgMarkupToPngDataUrl(svg, width, height)
}

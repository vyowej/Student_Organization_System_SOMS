import { useMemo, useState } from 'react'
import Badge from './Badge.jsx'
import Button from './Button.jsx'
import Icon from './Icon.jsx'
import Modal from './Modal.jsx'
import {
  buildCsvContent,
  downloadCsv,
  downloadExcel,
  extractExportHeadings,
} from '../../data/exportUtils.js'

export default function ExportPreviewModal({
  open,
  onClose,
  format = 'csv',
  onFormatChange,
  title = 'Export Preview',
  baseFilename = 'export',
  rows = [],
  charts = [],
  reportMeta = null,
  onDownloaded,
}) {
  const [viewMode, setViewMode] = useState('table')

  const isExcel = format === 'excel'
  const resolvedFilename = `${baseFilename}.${isExcel ? 'xls' : 'csv'}`
  const headings = useMemo(() => extractExportHeadings(rows), [rows])
  const validCharts = useMemo(() => (Array.isArray(charts) ? charts.filter((c) => c?.dataUrl) : []), [charts])
  const resolvedMeta = useMemo(
    () => ({
      reportTitle: reportMeta?.reportTitle || title.replace(/\s*Export Preview$/i, ' Report'),
      subtitle:
        reportMeta?.subtitle ||
        'Office of Student Affairs · UNIDOS Student Organization Management System',
      periodLabel: reportMeta?.periodLabel || 'Current Filter Selection',
      academicTerm: reportMeta?.academicTerm || '',
      preparedBy: reportMeta?.preparedBy || 'System Administrator',
      summaryStats: Array.isArray(reportMeta?.summaryStats) ? reportMeta.summaryStats : [],
    }),
    [reportMeta, title],
  )
  const [generatedLabel] = useState(() =>
    new Date().toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    }),
  )
  const rawCsvPreview = useMemo(() => {
    if (!open || viewMode !== 'raw' || isExcel || !rows.length) return ''
    return buildCsvContent(rows).replace(/^\uFEFF/, '')
  }, [open, viewMode, isExcel, rows])

  function handleDownload() {
    const ok = isExcel
      ? downloadExcel(resolvedFilename, rows, validCharts, resolvedMeta)
      : downloadCsv(resolvedFilename, rows)
    onDownloaded?.({ ok, format, filename: resolvedFilename, count: rows.length })
    if (ok) onClose?.()
  }

  function handlePrintPdf() {
    if (typeof window === 'undefined') return
    const escapeHtml = (val) =>
      String(val ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')

    const kpiHtml = resolvedMeta.summaryStats.length
      ? `<div class="kpi-grid">${resolvedMeta.summaryStats
          .map(
            (stat) =>
              `<div class="kpi-card"><span>${escapeHtml(stat.label)}</span><strong>${escapeHtml(stat.value)}</strong>${stat.detail ? `<small>${escapeHtml(stat.detail)}</small>` : ''}</div>`,
          )
          .join('')}</div>`
      : ''

    const figuresHtml = validCharts
      .map(
        (chart, idx) =>
          `<section class="figure-block">
            <div class="figure-text">
              <div class="figure-kicker">Figure ${idx + 1}</div>
              <h3>${escapeHtml(chart.title || 'Chart')}</h3>
              ${chart.subtitle ? `<p class="figure-sub">${escapeHtml(chart.subtitle)}</p>` : ''}
              ${chart.summary ? `<p class="figure-summary">${escapeHtml(chart.summary)}</p>` : ''}
              ${
                Array.isArray(chart.insights) && chart.insights.length
                  ? `<ul>${chart.insights.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>`
                  : ''
              }
            </div>
            <div class="figure-graphic">
              <img src="${chart.dataUrl}" alt="${escapeHtml(chart.title || 'Chart')}" />
            </div>
          </section>`,
      )
      .join('')

    const tableHtml = `
      <section class="data-section">
        <div class="section-heading">Detailed Data Breakdown (${rows.length.toLocaleString()} records)</div>
        <table>
          <thead><tr>${headings.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
          <tbody>${rows
            .map(
              (row) =>
                `<tr>${headings.map((h) => `<td>${escapeHtml(row?.[h] ?? '')}</td>`).join('')}</tr>`,
            )
            .join('')}</tbody>
        </table>
      </section>`

    const printWin = window.open('', '_blank', 'width=1080,height=800')
    if (!printWin) return
    printWin.document.write(`<!doctype html><html><head><title>${escapeHtml(resolvedMeta.reportTitle)}</title><style>
      @page { size: A4 landscape; margin: 14mm; }
      body{font-family:'Segoe UI',system-ui,-apple-system,sans-serif;color:#2f282c;margin:0;padding:8px 4px;line-height:1.45;}
      .report-header{border-bottom:2.5px solid #8f1538;padding-bottom:12px;margin-bottom:16px;}
      .report-org{font-size:11px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#8f1538;margin:0 0 3px;}
      .report-title{font-size:20px;font-weight:800;color:#2f282c;margin:0 0 4px;}
      .report-sub{font-size:12px;color:#625e66;margin:0 0 10px;}
      .report-meta{display:flex;flex-wrap:wrap;gap:18px;font-size:11px;color:#463e43;border-top:1px solid #e5dce0;padding-top:8px;}
      .kpi-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:16px;}
      .kpi-card{border:1px solid #e5dce0;border-radius:6px;padding:8px 10px;background:#fbf8f9;}
      .kpi-card span{display:block;font-size:10px;font-weight:700;text-transform:uppercase;color:#625e66;}
      .kpi-card strong{display:block;font-size:18px;font-weight:800;color:#4a0b1f;margin:2px 0;}
      .kpi-card small{display:block;font-size:10px;color:#625e66;}
      .figure-block{display:grid;grid-template-columns:1fr 1.65fr;gap:16px;align-items:center;border:1px solid #e5dce0;border-radius:8px;padding:12px 14px;margin-bottom:12px;page-break-inside:avoid;}
      .figure-kicker{font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.06em;color:#8f1538;margin-bottom:2px;}
      .figure-text h3{font-size:14px;font-weight:700;color:#2f282c;margin:0 0 4px;}
      .figure-sub{font-size:11px;color:#625e66;margin:0 0 6px;}
      .figure-summary{font-size:11.5px;font-weight:700;color:#4a0b1f;margin:0 0 6px;}
      .figure-text ul{margin:0;padding-left:16px;font-size:11px;color:#463e43;}
      .figure-text li{margin-bottom:2px;}
      .figure-graphic{text-align:center;}
      .figure-graphic img{max-width:100%;max-height:210px;height:auto;display:block;margin:0 auto;}
      .section-heading{font-size:13px;font-weight:800;color:#4a0b1f;margin:14px 0 8px;text-transform:uppercase;letter-spacing:0.04em;}
      table{width:100%;border-collapse:collapse;font-size:10.5px;}
      th,td{border:1px solid #e5dce0;padding:5px 7px;text-align:left;}
      th{background:#4a0b1f;color:#ffffff;font-weight:700;}
      tr:nth-child(even) td{background:#fcf9fa;}
      .signoff{display:grid;grid-template-columns:1fr 1fr;gap:40px;margin-top:24px;page-break-inside:avoid;font-size:11px;}
      .signoff-line{border-top:1px solid #2f282c;padding-top:4px;margin-top:28px;font-weight:700;}
      .signoff span{color:#625e66;font-size:10px;}
    </style></head><body>
      <header class="report-header">
        <p class="report-org">Western Mindanao State University · Student Affairs</p>
        <h1 class="report-title">${escapeHtml(resolvedMeta.reportTitle)}</h1>
        <p class="report-sub">${escapeHtml(resolvedMeta.subtitle)}</p>
        <div class="report-meta">
          <div><strong>Reporting Period:</strong> ${escapeHtml(resolvedMeta.periodLabel)}</div>
          ${resolvedMeta.academicTerm ? `<div><strong>Academic Term:</strong> ${escapeHtml(resolvedMeta.academicTerm)}</div>` : ''}
          <div><strong>Prepared By:</strong> ${escapeHtml(resolvedMeta.preparedBy)}</div>
          <div><strong>Generated:</strong> ${escapeHtml(generatedLabel)}</div>
        </div>
      </header>
      ${kpiHtml}
      ${figuresHtml}
      ${tableHtml}
      <footer class="signoff">
        <div><div class="signoff-line">${escapeHtml(resolvedMeta.preparedBy)}</div><span>Prepared by · UNIDOS Administrator</span></div>
        <div><div class="signoff-line">Office of Student Affairs</div><span>Noted by · Institutional Review</span></div>
      </footer>
    </body></html>`)
    printWin.document.close()
    printWin.focus()
    setTimeout(() => {
      printWin.print()
    }, 250)
  }

  return (
    <Modal
      className="export-preview-modal"
      onClose={onClose}
      open={open}
      size="lg"
      title={title}
    >
      <div className="export-preview-shell">
        <div className="export-preview-toolbar">
          <div className="export-preview-meta">
            <Badge tone={isExcel ? 'success' : 'info'}>
              {isExcel ? 'Excel (.xls)' : 'CSV (.csv)'}
            </Badge>
            <code className="export-preview-filename">{resolvedFilename}</code>
            <span className="export-preview-counts">
              <strong>{rows.length.toLocaleString()}</strong> {rows.length === 1 ? 'row' : 'rows'} ·{' '}
              <strong>{headings.length}</strong> {headings.length === 1 ? 'column' : 'columns'}
            </span>
          </div>

          <div className="export-preview-controls">
            {onFormatChange && (
              <div aria-label="Export format" className="export-preview-segmented" role="group">
                <button
                  aria-pressed={!isExcel}
                  className={!isExcel ? 'is-active' : ''}
                  onClick={() => onFormatChange('csv')}
                  type="button"
                >
                  CSV
                </button>
                <button
                  aria-pressed={isExcel}
                  className={isExcel ? 'is-active' : ''}
                  onClick={() => {
                    onFormatChange('excel')
                    if (viewMode === 'raw') setViewMode('table')
                  }}
                  type="button"
                >
                  Excel
                </button>
              </div>
            )}

            {!isExcel && (
              <div aria-label="Preview mode" className="export-preview-segmented" role="group">
                <button
                  aria-pressed={viewMode === 'table'}
                  className={viewMode === 'table' ? 'is-active' : ''}
                  onClick={() => setViewMode('table')}
                  type="button"
                >
                  Table Layout
                </button>
                <button
                  aria-pressed={viewMode === 'raw'}
                  className={viewMode === 'raw' ? 'is-active' : ''}
                  onClick={() => setViewMode('raw')}
                  type="button"
                >
                  Raw CSV
                </button>
              </div>
            )}
          </div>
        </div>

        {validCharts.length > 0 && !isExcel && (
          <p className="export-preview-notice">
            CSV exports contain tabular data only. Switch to <strong>Excel</strong> to include the formal report header and {validCharts.length} analytics graphs.
          </p>
        )}

        {viewMode === 'raw' && !isExcel ? (
          <pre className="export-preview-raw">{rawCsvPreview}</pre>
        ) : (
          <div className="export-preview-document">
            {isExcel && (
              <header className="export-report-header">
                <p className="export-report-org">Western Mindanao State University · Student Affairs</p>
                <h3 className="export-report-title">{resolvedMeta.reportTitle}</h3>
                <p className="export-report-sub">{resolvedMeta.subtitle}</p>
                <div className="export-report-meta">
                  <span><strong>Period:</strong> {resolvedMeta.periodLabel}</span>
                  {resolvedMeta.academicTerm && (
                    <span><strong>Term:</strong> {resolvedMeta.academicTerm}</span>
                  )}
                  <span><strong>Prepared by:</strong> {resolvedMeta.preparedBy}</span>
                  <span><strong>Date:</strong> {generatedLabel}</span>
                </div>
              </header>
            )}

            {isExcel && resolvedMeta.summaryStats.length > 0 && (
              <div className="export-report-kpis">
                {resolvedMeta.summaryStats.map((stat) => (
                  <div className="export-report-kpi" key={stat.label}>
                    <span>{stat.label}</span>
                    <strong>{stat.value}</strong>
                    {stat.detail && <small>{stat.detail}</small>}
                  </div>
                ))}
              </div>
            )}

            {isExcel && validCharts.length > 0 && (
              <section className="export-preview-charts">
                <div className="export-preview-charts-head">
                  <strong>Analytical Figures ({validCharts.length})</strong>
                  <span>Included alongside text in Excel &amp; PDF</span>
                </div>
                <div className="export-report-figures">
                  {validCharts.map((chart, idx) => (
                    <article className="export-report-figure" key={`${chart.title}-${idx}`}>
                      <div className="export-report-figure-copy">
                        <span className="export-report-figure-num">Figure {idx + 1}</span>
                        <h4>{chart.title}</h4>
                        {chart.subtitle && <p className="export-report-figure-sub">{chart.subtitle}</p>}
                        {chart.summary && <p className="export-report-figure-summary">{chart.summary}</p>}
                        {Array.isArray(chart.insights) && chart.insights.length > 0 && (
                          <ul>
                            {chart.insights.map((line, i) => (
                              <li key={i}>{line}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                      <div className="export-report-figure-img">
                        <img alt={chart.title} src={chart.dataUrl} />
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}

            <div className="export-preview-table-wrap">
              <table className="export-preview-table">
                <thead>
                  <tr>
                    <th className="export-preview-row-num">#</th>
                    {headings.map((heading) => (
                      <th key={heading}>{heading}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      <td className="export-preview-row-num">{rowIndex + 1}</td>
                      {headings.map((heading) => {
                        const val = row?.[heading] ?? ''
                        return (
                          <td key={heading} title={String(val)}>
                            {String(val) || '—'}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="export-preview-actions">
          <Button onClick={onClose} type="button" variant="secondary">
            Cancel
          </Button>
          {isExcel && validCharts.length > 0 && (
            <Button onClick={handlePrintPdf} type="button" variant="secondary">
              <Icon name="reports" size={14} />
              <span>Print / Save PDF</span>
            </Button>
          )}
          <Button onClick={handleDownload} type="button" variant="primary">
            <Icon name="download" size={14} />
            <span>Download {isExcel ? 'Excel (.xls)' : 'CSV'}</span>
          </Button>
        </div>
      </div>
    </Modal>
  )
}

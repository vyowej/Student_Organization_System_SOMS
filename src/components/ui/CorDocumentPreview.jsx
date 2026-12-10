/**
 * Certificate of Registration (COR) Visual Preview & Download Component
 *
 * Displays a clear visual preview of the student's COR (image or PDF)
 * right alongside the functional "Download COR" button and full-size viewer.
 */
import { useEffect, useState } from 'react'
import Button from './Button.jsx'
import Icon from './Icon.jsx'
import Modal from './Modal.jsx'
import { downloadFileFromEndpoint, triggerFileDownload } from '../../data/fileDownload.js'

function isPdfDataUrl(url = '', fileName = '') {
  return (
    String(url).toLowerCase().startsWith('data:application/pdf') ||
    /\.pdf$/i.test(String(fileName || ''))
  )
}

function isImageDataUrl(url = '') {
  return String(url).toLowerCase().startsWith('data:image/')
}

export default function CorDocumentPreview({
  endpoint = '',
  fileName = '',
  studentName = 'Student',
  hasCor = true,
  inlineDataUrl = '',
  compact = false,
  onDownloadError,
}) {
  const [fetchState, setFetchState] = useState({
    endpoint: '',
    dataUrl: '',
    fileName: '',
    error: '',
  })
  const [downloading, setDownloading] = useState(false)
  const [zoomOpen, setZoomOpen] = useState(false)

  useEffect(() => {
    let active = true
    if (inlineDataUrl || !hasCor || !endpoint) {
      return undefined
    }

    fetch(endpoint)
      .then(async (res) => {
        const payload = await res.json().catch(() => ({}))
        if (!active) return
        if (!res.ok || !payload?.cor_file_data) {
          setFetchState({
            endpoint,
            dataUrl: '',
            fileName: payload?.cor_file_name || fileName || '',
            error: payload?.error || 'COR preview is currently unavailable.',
          })
          return
        }
        setFetchState({
          endpoint,
          dataUrl: payload.cor_file_data,
          fileName: payload.cor_file_name || fileName || 'COR-document',
          error: '',
        })
      })
      .catch(() => {
        if (active) {
          setFetchState({
            endpoint,
            dataUrl: '',
            fileName: fileName || '',
            error: 'Network error while loading COR preview.',
          })
        }
      })

    return () => {
      active = false
    }
  }, [endpoint, fileName, hasCor, inlineDataUrl])

  const resolvedDataUrl = inlineDataUrl || (fetchState.endpoint === endpoint ? fetchState.dataUrl : '')
  const resolvedFileName =
    (fetchState.endpoint === endpoint && fetchState.fileName) || fileName || 'COR-document'
  const resolvedError = inlineDataUrl ? '' : (fetchState.endpoint === endpoint ? fetchState.error : '')
  const isLoading = Boolean(!inlineDataUrl && hasCor && endpoint && fetchState.endpoint !== endpoint)

  const isImage = isImageDataUrl(resolvedDataUrl)
  const isPdf = !isImage && isPdfDataUrl(resolvedDataUrl, resolvedFileName) && Boolean(resolvedDataUrl)

  async function handleDownload() {
    if (resolvedDataUrl) {
      triggerFileDownload(resolvedDataUrl, resolvedFileName)
      return
    }
    if (!endpoint) {
      onDownloadError?.('No downloadable COR endpoint is available.')
      return
    }
    setDownloading(true)
    const res = await downloadFileFromEndpoint({
      endpoint,
      dataField: 'cor_file_data',
      nameField: 'cor_file_name',
      fallbackName: resolvedFileName,
    })
    setDownloading(false)
    if (!res.ok) {
      onDownloadError?.(res.error || 'Unable to download COR file.')
    }
  }

  return (
    <div className={`cor-preview-card${compact ? ' is-compact' : ''}`}>
      <div className="cor-preview-header">
        <div className="cor-preview-title-group">
          <Icon name="file" size={16} />
          <div style={{ minWidth: 0 }}>
            <strong>Certificate of Registration (COR)</strong>
            <span className="cor-preview-filename text-wrap-anywhere">
              {resolvedFileName || 'On institutional file'}
            </span>
          </div>
        </div>
        <div className="cor-preview-actions">
          {resolvedDataUrl && isImage && (
            <Button onClick={() => setZoomOpen(true)} size="sm" type="button" variant="ghost">
              <Icon name="external-link" size={13} /> Enlarge
            </Button>
          )}
          {(hasCor || resolvedDataUrl) && (
            <Button
              disabled={downloading}
              onClick={handleDownload}
              size="sm"
              type="button"
              variant="secondary"
            >
              <Icon name="download" size={13} /> {downloading ? 'Downloading…' : 'Download COR'}
            </Button>
          )}
        </div>
      </div>

      <div className="cor-preview-viewport">
        {isLoading ? (
          <div aria-busy="true" className="skeleton-card cor-preview-skeleton" />
        ) : isImage ? (
          <button
            aria-label={`Inspect full-size COR for ${studentName}`}
            className="cor-preview-image-btn"
            onClick={() => setZoomOpen(true)}
            title="Click to enlarge COR"
            type="button"
          >
            <img
              alt={`Certificate of Registration for ${studentName}`}
              className="cor-preview-image"
              src={resolvedDataUrl}
            />
          </button>
        ) : isPdf ? (
          <iframe
            className="cor-preview-pdf"
            src={resolvedDataUrl}
            title={`Certificate of Registration PDF for ${studentName}`}
          />
        ) : (
          <div className="cor-preview-empty">
            <Icon name="file" size={20} />
            <p>{resolvedError || (hasCor ? 'No visual preview available for this COR file.' : 'No COR document uploaded yet.')}</p>
          </div>
        )}
      </div>

      {zoomOpen && isImage && (
        <Modal
          onClose={() => setZoomOpen(false)}
          open={zoomOpen}
          size="xl"
          title={`Certificate of Registration — ${studentName}`}
        >
          <div className="cor-lightbox-body">
            <img
              alt={`Full-size Certificate of Registration for ${studentName}`}
              className="cor-lightbox-image"
              src={resolvedDataUrl}
            />
            <div className="cor-lightbox-actions">
              <Button onClick={handleDownload} type="button" variant="secondary">
                <Icon name="download" size={14} /> Download COR
              </Button>
              <Button onClick={() => setZoomOpen(false)} type="button" variant="primary">
                Close
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}

export function resolveModalTone(tone = '', status = '') {
  const direct = String(tone || '').trim().toLowerCase()
  if (['success', 'warning', 'danger', 'info'].includes(direct)) return direct

  const norm = String(status || '').trim().toUpperCase().replace(/\s+/g, '_')
  if (!norm) return ''
  if (['APPROVED', 'PUBLISHED', 'VERIFIED', 'ACTIVE', 'ATTENDED', 'REGISTERED', 'COMPLETED'].includes(norm)) {
    return 'success'
  }
  if (['PENDING', 'SUBMITTED', 'UNDER_REVIEW', 'PENDING_VERIFICATION', 'RETURNED', 'RETURNED_FOR_REVISION', 'DRAFT', 'INACTIVE', 'DEMOTE'].includes(norm)) {
    return 'warning'
  }
  if (['REJECTED', 'CANCELLED', 'SUSPENDED', 'ARCHIVED', 'REMOVE', 'REMOVED', 'EVENT_FULL', 'REGISTRATION_CLOSED'].includes(norm)) {
    return 'danger'
  }
  return ''
}

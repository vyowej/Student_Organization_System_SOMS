import Badge from '../ui/Badge.jsx'
import Icon from '../ui/Icon.jsx'

export default function PositionAccessNotice({
  officerPermissions,
  requiredRole,
  actionSummary,
  compact = false,
  tone = 'restricted',
}) {
  if (!officerPermissions || officerPermissions.isAdminOverride) return null

  const badgeTone = tone === 'info' ? 'info' : 'warning'

  return (
    <div
      className={`officer-position-notice${compact ? ' is-compact' : ''}${tone === 'info' ? ' is-info' : ''}`}
      role="status"
    >
      <span aria-hidden="true" className="officer-position-notice-icon">
        <Icon name={tone === 'info' ? 'shield' : 'lock'} size={compact ? 15 : 17} />
      </span>
      <div className="officer-position-notice-body">
        <div className="officer-position-notice-head">
          <strong>
            {tone === 'info'
              ? `Position Scope · ${officerPermissions.displayTitle}`
              : `View-Only for ${officerPermissions.displayTitle}`}
          </strong>
          <Badge tone={badgeTone}>{officerPermissions.tierLabel}</Badge>
        </div>
        <p>
          {tone === 'info'
            ? actionSummary
            : `${actionSummary} Reserved for ${requiredRole}.`}
        </p>
      </div>
    </div>
  )
}

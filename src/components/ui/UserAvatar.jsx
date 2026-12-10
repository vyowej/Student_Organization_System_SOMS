/**
 * Consistent User Avatar & Profile Identity Banner (`src/components/ui/UserAvatar.jsx`)
 *
 * Standardizes user avatar initials, display names, role badges, and profile
 * identity cards across the Navbar, Sidebar, Student, Officer, Adviser, and Admin portals.
 */
import Badge from './Badge.jsx'
import { getUserInitials, getUserProfileSummary } from '../../data/displayName.js'

export function UserAvatar({
  person = null,
  name = '',
  image = '',
  size = 'md',
  tone = 'crimson',
  className = '',
}) {
  const initials = getUserInitials(person || name, 'U')
  return (
    <span
      aria-hidden="true"
      className={`unidos-user-avatar unidos-user-avatar--${size} unidos-user-avatar--${tone}${className ? ` ${className}` : ''}`}
    >
      {image ? (
        <img alt="" className="unidos-user-avatar-img" src={image} />
      ) : (
        initials
      )}
    </span>
  )
}

export function UserProfileBanner({
  user,
  activePortalRole = '',
  officerPositionLabel = '',
  extraBadges = null,
  actions = null,
  compact = false,
}) {
  const profile = getUserProfileSummary(user, { activePortalRole, officerPositionLabel })

  return (
    <div className={`unidos-profile-banner${compact ? ' is-compact' : ''}`}>
      <UserAvatar person={user} size={compact ? 'md' : 'lg'} />
      <div className="unidos-profile-banner-copy">
        <div className="unidos-profile-banner-name-row">
          <strong className="text-wrap-anywhere">{profile.fullName}</strong>
          <Badge tone="crimson">{profile.roleLabel}</Badge>
          {extraBadges}
        </div>
        <div className="unidos-profile-banner-meta">
          <span className="text-wrap-anywhere">{profile.email}</span>
          {profile.identifierValue && profile.identifierValue !== '—' && (
            <>
              <i aria-hidden="true">·</i>
              <span className="tabular-nums">
                {profile.identifierLabel}: <strong>{profile.identifierValue}</strong>
              </span>
            </>
          )}
          {profile.programLine && (
            <>
              <i aria-hidden="true">·</i>
              <span>{profile.programLine}</span>
            </>
          )}
        </div>
      </div>
      {actions && <div className="unidos-profile-banner-actions">{actions}</div>}
    </div>
  )
}

export default UserAvatar

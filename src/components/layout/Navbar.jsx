/**
 * Portal Top Navigation Bar
 *
 * Displays the UNIDOS brand, active portal role label, user display name,
 * Coordinator / Admin portal switchers, unread notification badge, profile link,
 * and logout confirmation modal.
 */
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/useAuth.js'
import Button from '../ui/Button.jsx'
import Icon from '../ui/Icon.jsx'
import Modal from '../ui/Modal.jsx'
import WmsuLogo from '../ui/WmsuLogo.jsx'
import { UserAvatar } from '../ui/UserAvatar.jsx'
import { getUserProfileSummary } from '../../data/displayName.js'
import { hasOfficerAccess, hasStudentAccess } from '../../data/orgWorkspace.js'

function Brand({ to = '/' }) {
  return (
    <Link aria-label="UNIDOS portal home" className="brand" to={to}>
      <WmsuLogo className="brand-seal" />
      <span className="brand-copy">
        <strong>UNIDOS</strong>
        <span>Student Organization Management System</span>
      </span>
    </Link>
  )
}

export { Brand }

function NotificationPopover({
  role,
  notificationCount,
  notificationLink,
  notifications,
  onMarkAllNotificationsRead,
  onMarkNotificationRead,
  onDeleteNotification,
  onRefreshNotifications,
}) {
  const navigate = useNavigate()
  const location = useLocation()
  const [openAtPath, setOpenAtPath] = useState(null)
  const open = openAtPath === location.pathname
  const [filter, setFilter] = useState('All')
  const [moreOpen, setMoreOpen] = useState(false)
  const [isCompactViewport, setIsCompactViewport] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 1024px)').matches : false,
  )
  const triggerRef = useRef(null)
  const dialogRef = useRef(null)
  const wasOpen = useRef(false)
  const title = 'Notifications'
  const filteredItems = notifications.filter((item) => {
    if (filter === 'Unread') return !item.read
    return true
  })

  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const mq = window.matchMedia('(max-width: 1024px)')
    const onChange = (event) => setIsCompactViewport(event.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    if (!open) {
      if (wasOpen.current) triggerRef.current?.focus()
      wasOpen.current = false
      return undefined
    }
    wasOpen.current = true
    const previousFocus = document.activeElement
    const previousOverflow = document.body.style.overflow
    const dialog = dialogRef.current
    if (isCompactViewport) document.body.style.overflow = 'hidden'
    const focusable = () => [...(dialog?.querySelectorAll('button:not([disabled]), a[href]') ?? [])]
    focusable()[0]?.focus()

    function onPointerDown(event) {
      if (!dialog?.contains(event.target) && !triggerRef.current?.contains(event.target)) setOpenAtPath(null)
    }
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        setOpenAtPath(null)
        return
      }
      if (event.key !== 'Tab' || !dialog) return
      const items = focusable()
      if (!items.length) return
      if (event.shiftKey && document.activeElement === items[0]) {
        event.preventDefault()
        items.at(-1)?.focus()
      } else if (!event.shiftKey && document.activeElement === items.at(-1)) {
        event.preventDefault()
        items[0]?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
      if (previousFocus instanceof HTMLElement && !dialog?.contains(previousFocus)) previousFocus.focus()
    }
  }, [open, isCompactViewport])

  function openItem(item) {
    onMarkNotificationRead(item)
    setOpenAtPath(null)
    navigate(item.to || notificationLink)
  }

  function renderItem(item) {
    return (
      <article className={`notification-popover-item${item.read ? '' : ' is-unread'}`} key={`${item.source}-${item.id}`}>
        <button className="notification-item-open" onClick={() => openItem(item)} type="button">
          <span className="notification-avatar"><Icon name={item.icon || 'bell'} size={17} /></span>
          <span className="notification-item-copy">
            <strong>{item.title}</strong>
            <span>{item.text}</span>
            <small>{item.time || 'Earlier'}</small>
          </span>
          {!item.read && <i aria-label="Unread" className="notification-unread-dot" />}
        </button>
        <div className="notification-item-actions">
          <button className="notification-review" onClick={() => openItem(item)} type="button">
            {item.canReview ? 'Review' : 'View'}
          </button>
          {onDeleteNotification && (
            <button
              aria-label={`Dismiss notification: ${item.title}`}
              className="notification-dismiss"
              onClick={(event) => {
                event.stopPropagation()
                onDeleteNotification(item)
              }}
              title="Dismiss notification"
              type="button"
            >
              ×
            </button>
          )}
        </div>
      </article>
    )
  }

  function togglePopover() {
    if (open) {
      setOpenAtPath(null)
      setMoreOpen(false)
    } else {
      setOpenAtPath(location.pathname)
      setMoreOpen(false)
      onRefreshNotifications?.()
    }
  }

  return (
    <div className="topbar-notification-anchor">
      <button
        aria-label={notificationCount > 0 ? `${title} (${notificationCount} unread)` : `Open ${title.toLowerCase()}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="icon-button notification-button"
        onClick={togglePopover}
        ref={triggerRef}
        type="button"
      >
        <Icon className="topbar-icon" name="bell" size={20} />
        {notificationCount > 0 && (
          <span aria-label={`${notificationCount} unread`} className="notification-badge">
            {notificationCount > 99 ? '99+' : notificationCount}
          </span>
        )}
      </button>
      {open && (() => {
        const popoverContent = (
          <>
            <button aria-label={`Close ${title.toLowerCase()}`} className="notification-popover-backdrop" onClick={() => setOpenAtPath(null)} type="button" />
            <section aria-label={title} aria-modal={isCompactViewport} className="notification-popover" ref={dialogRef} role="dialog" tabIndex={-1}>
              <div aria-hidden="true" className="notification-sheet-handle" />
              <header className="notification-popover-header">
                <h2>{title}</h2>
                <div className="notification-popover-header-actions">
                  {notificationCount > 0 && (
                    <button
                      className="notification-inline-mark-all"
                      onClick={() => {
                        onMarkAllNotificationsRead()
                        setMoreOpen(false)
                      }}
                      type="button"
                    >
                      Mark all read
                    </button>
                  )}
                  <Link aria-label={`Open full ${title.toLowerCase()} destination`} className="icon-button notification-open-page" onClick={() => setOpenAtPath(null)} to={notificationLink}>
                    <Icon name="arrow-right" size={17} />
                  </Link>
                  <button aria-expanded={moreOpen} aria-label="More notification options" className="icon-button notification-more" onClick={() => setMoreOpen((current) => !current)} type="button">•••</button>
                  {moreOpen && (
                    <button
                      className="notification-mark-all"
                      onClick={() => {
                        onMarkAllNotificationsRead()
                        setMoreOpen(false)
                      }}
                      type="button"
                    >
                      Mark all as read
                    </button>
                  )}
                </div>
              </header>
              <div aria-label="Notifications filter" className="notification-tabs" role="group">
                {['All', 'Unread'].map((tab) => (
                  <button aria-pressed={filter === tab} className={filter === tab ? 'is-selected' : ''} key={tab} onClick={() => setFilter(tab)} type="button">{tab}</button>
                ))}
              </div>
              {notifications.length > 0 && filteredItems.length > 0 ? (
                <div className="notification-popover-list">
                  {filter === 'All' ? (
                    <>
                      {filteredItems.some((item) => !item.read) && <>
                        <p className="notification-group-label">New</p>
                        {filteredItems.filter((item) => !item.read).map(renderItem)}
                      </>}
                      {filteredItems.some((item) => item.read) && <>
                        <p className="notification-group-label">Earlier</p>
                        {filteredItems.filter((item) => item.read).map(renderItem)}
                      </>}
                    </>
                  ) : (
                    <>
                      <p className="notification-group-label">{filter}</p>
                      {filteredItems.map(renderItem)}
                    </>
                  )}
                </div>
              ) : (
                <div className="notification-empty">
                  <span aria-hidden="true">✓</span>
                  <strong>You’re all caught up</strong>
                  <p>{filter === 'Unread' ? 'There are no unread updates right now.' : 'New updates will appear here.'}</p>
                </div>
              )}
              <Link className="notification-popover-footer" onClick={() => setOpenAtPath(null)} to={notificationLink}>
                {role === 'Organization Adviser' || role === 'Student Affairs Admin'
                  ? 'Open Approval Center'
                  : role === 'Student'
                    ? 'View Campus Events'
                    : 'View announcements'}
              </Link>
            </section>
          </>
        )
        return isCompactViewport && typeof document !== 'undefined'
          ? createPortal(popoverContent, document.body)
          : popoverContent
      })()}
    </div>
  )
}

export default function Navbar({
  role,
  notificationCount = 0,
  notificationLink,
  notifications = [],
  onMarkAllNotificationsRead = () => {},
  onMarkNotificationRead = () => {},
  onDeleteNotification,
  onRefreshNotifications,
  profileLink,
  onMenuClick,
  isMenuOpen,
  organizations = [],
  activeOrganizationId = '',
  officerPositionLabel = '',
  onSelectOrganization = () => {},
}) {
  const { currentUser, logout, setActiveRole } = useAuth()
  const navigate = useNavigate()
  const [logoutOpen, setLogoutOpen] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)

  const roleLabel = role === 'Student'
    ? 'UNIDOS Student Portal'
    : role === 'Organization Officer'
      ? (officerPositionLabel ? `UNIDOS Officer · ${officerPositionLabel}` : 'UNIDOS Organization Officer')
      : role === 'Organization Adviser'
        ? (currentUser?.isCoordinator ? 'UNIDOS Adviser & Coordinator' : 'UNIDOS Adviser Portal')
        : 'UNIDOS Global Admin'

  const portalHome = role === 'Student'
    ? '/student/dashboard'
    : role === 'Organization Officer'
      ? '/officer/dashboard'
      : role === 'Organization Adviser'
        ? '/adviser/dashboard'
        : '/admin/dashboard'

  const isGlobalAdmin = Boolean(currentUser?.isGlobalAdmin || currentUser?.role === 'ADMIN')
  const isCoordinator = Boolean(currentUser?.isCoordinator)
  const canOpenOfficerPortal = hasOfficerAccess(currentUser)
  const canOpenStudentPortal = hasStudentAccess(currentUser)
  const userProfile = getUserProfileSummary(currentUser, {
    activePortalRole: role,
    officerPositionLabel,
  })

  function closeLogoutDialog() {
    setLogoutOpen(false)
    setIsLoggingOut(false)
  }

  function confirmLogout() {
    setIsLoggingOut(true)
    window.requestAnimationFrame(() => {
      logout()
      setLogoutOpen(false)
      navigate('/login', { replace: true })
    })
  }

  const topbarRef = useRef(null)
  useEffect(() => {
    const el = topbarRef.current
    if (!el || typeof window === 'undefined') return undefined
    const syncHeight = () => {
      const h = Math.ceil(el.getBoundingClientRect().height)
      if (h > 0) document.documentElement.style.setProperty('--topbar-height', `${h}px`)
    }
    syncHeight()
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(syncHeight)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  return (
    <header className="topbar" ref={topbarRef}>
      <div className="topbar-start">
        <button
          aria-controls="portal-sidebar"
          aria-expanded={isMenuOpen}
          aria-label={isMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          className="icon-button mobile-menu-button"
          onClick={onMenuClick}
          type="button"
        >
          <Icon className="topbar-icon" name={isMenuOpen ? 'close' : 'menu'} size={20} />
        </button>
        <Brand to={portalHome} />
        <span className="topbar-role">{roleLabel}</span>
      </div>
      <div className="topbar-actions">
        <div className="topbar-switchers">
          {isGlobalAdmin && role !== 'Organization Adviser' && (
            <button
              className="portal-switcher"
              onClick={() => {
                setActiveRole('ADVISER')
                navigate('/adviser/dashboard')
              }}
              type="button"
            >
              Adviser View
            </button>
          )}
          {isGlobalAdmin && role !== 'Student Affairs Admin' && (
            <button
              className="portal-switcher"
              onClick={() => {
                setActiveRole('ADMIN')
                navigate('/admin/dashboard')
              }}
              type="button"
            >
              Back to Admin
            </button>
          )}
          {!isGlobalAdmin && role === 'Student' && canOpenOfficerPortal && (
            <button
              className="portal-switcher"
              onClick={() => {
                setActiveRole('OFFICER')
                navigate('/officer/dashboard')
              }}
              type="button"
            >
              Officer Portal
            </button>
          )}
          {!isGlobalAdmin && role === 'Organization Officer' && canOpenStudentPortal && (
            <button
              className="portal-switcher"
              onClick={() => {
                setActiveRole('STUDENT')
                navigate('/student/dashboard')
              }}
              type="button"
            >
              Student Portal
            </button>
          )}
          {role === 'Organization Officer' && (() => {
            const officerOrgIds = new Set(
              (currentUser?.organizationRoles || []).map((item) =>
                String(item.organizationId ?? item.organization_id)
              )
            )
            const selectableOrgs = isGlobalAdmin
              ? organizations
              : organizations.filter((org) => officerOrgIds.has(String(org.id)))
            const showSwitcher = isGlobalAdmin ? selectableOrgs.length > 0 : selectableOrgs.length > 1
            if (!showSwitcher) return null
            return (
              <select
                aria-label="Switch active organization"
                className="portal-switcher portal-org-switcher"
                onChange={(event) => onSelectOrganization(Number(event.target.value) || event.target.value)}
                value={activeOrganizationId}
              >
                {selectableOrgs.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.acronym || org.name}
                  </option>
                ))}
              </select>
            )
          })()}
          {isCoordinator && !isGlobalAdmin && role === 'Organization Adviser' && (
            <button
              className="portal-switcher"
              onClick={() => navigate('/admin/users')}
              type="button"
            >
              Manage Advisers
            </button>
          )}
          {isCoordinator && !isGlobalAdmin && role === 'Student Affairs Admin' && (
            <button
              className="portal-switcher"
              onClick={() => navigate('/adviser/dashboard')}
              type="button"
            >
              Adviser Portal
            </button>
          )}
        </div>
        <div className="topbar-utilities">
          <NotificationPopover
            notificationCount={notificationCount}
            notificationLink={notificationLink}
            notifications={notifications}
            onDeleteNotification={onDeleteNotification}
            onMarkAllNotificationsRead={onMarkAllNotificationsRead}
            onMarkNotificationRead={onMarkNotificationRead}
            onRefreshNotifications={onRefreshNotifications}
            role={role}
          />
          <Link
            aria-label={`Open profile for ${userProfile.fullName}`}
            className="topbar-profile-chip"
            title={`${userProfile.fullName} · ${userProfile.roleLabel}`}
            to={profileLink}
          >
            <UserAvatar person={currentUser} size="sm" />
            <span className="topbar-profile-copy">
              <strong>{userProfile.fullName}</strong>
              <small>{userProfile.roleLabel}</small>
            </span>
          </Link>
          <Button className="topbar-logout" onClick={() => setLogoutOpen(true)} variant="secondary">Logout</Button>
        </div>
      </div>
      <Modal onClose={closeLogoutDialog} open={logoutOpen} size="sm" title="Log out of UNIDOS?">
        <div className="logout-dialog-content">
          <span aria-hidden="true" className="logout-dialog-icon">
            <svg fill="none" viewBox="0 0 24 24"><path d="M10 4H5.5A1.5 1.5 0 0 0 4 5.5v13A1.5 1.5 0 0 0 5.5 20H10M14 16l4-4-4-4m4 4H9" /></svg>
          </span>
          <p>You'll need to sign in again to access your account.</p>
        </div>
        <div className="logout-dialog-actions">
          <Button disabled={isLoggingOut} onClick={closeLogoutDialog} variant="secondary">Cancel</Button>
          <Button aria-busy={isLoggingOut} disabled={isLoggingOut} onClick={confirmLogout}>
            {isLoggingOut ? <><span aria-hidden="true" className="logout-loading-spinner" /> Logging out…</> : 'Log out'}
          </Button>
        </div>
      </Modal>
    </header>
  )
}

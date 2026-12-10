/**
 * Role-Based Access Control (RBAC) Permissions Manager (`src/components/officer/RbacPermissionsManager.jsx`)
 *
 * Allows the Organization President (or Student Affairs Admin / authorized RBAC manager)
 * to inspect and configure per-organization permissions across all 8 hierarchy roles:
 *   Tier 0: Faculty Adviser (`ADVISER`)
 *   Tier 1–7: President, Vice President, Secretary, Treasurer, Auditor, PIO (`PRO`), Committee Chairperson (`OTHER_OFFICER`)
 *
 * Supports:
 *   - One-click Presidential Authority Delegation (grant / revoke) for tier-based roles
 *   - Granular per-permission toggles grouped by functional domain
 *   - Resetting a role back to its canonical defaults
 *   - Read-only transparency mode for officers/advisers without `manageRolePermissions`
 */
import { useMemo, useState } from 'react'
import {
  OFFICER_POSITION_PROFILES,
  PERMISSION_CATALOG,
  PRESIDENTIAL_DELEGABLE_PERMISSIONS,
  PRESIDENT_LOCKED_PERMISSIONS,
} from '../../data/officerPermissions.js'
import { CONFIGURABLE_RBAC_ROLES } from '../../data/officerHierarchy.js'
import Badge from '../ui/Badge.jsx'
import Button from '../ui/Button.jsx'
import Card from '../ui/Card.jsx'
import { useToast } from '../ui/useToast.js'

const GROUP_ORDER = [
  'Governance & Organization',
  'Membership & Onboarding',
  'Events & Proposals',
  'Attendance & Turnout',
  'Documents & Communications',
  'Adviser Oversight',
]

export default function RbacPermissionsManager({
  organizationId,
  organizationName = 'Your Organization',
  rbacMatrix = null,
  canManageRbac = false,
  onSaveRolePermissions,
}) {
  const { showToast } = useToast()
  const [selectedRoleCode, setSelectedRoleCode] = useState('VICE_PRESIDENT')
  const [draftEdit, setDraftEdit] = useState(null)
  const [saving, setSaving] = useState(false)

  const rolesList = useMemo(() => {
    const serverRoles = Array.isArray(rbacMatrix?.roles) ? rbacMatrix.roles : []
    return CONFIGURABLE_RBAC_ROLES.map((entry) => {
      const fromServer = serverRoles.find((r) => r.roleCode === entry.code)
      const fallbackProfile = OFFICER_POSITION_PROFILES[entry.code] || OFFICER_POSITION_PROFILES.OTHER_OFFICER
      return {
        roleCode: entry.code,
        title: fromServer?.title || entry.title,
        rank: entry.rank,
        tierLabel: entry.tierLabel,
        isAdviser: entry.code === 'ADVISER',
        isPresident: entry.code === 'PRESIDENT',
        defaultPermissions: fromServer?.defaultPermissions || fallbackProfile.permissions,
        effectivePermissions: fromServer?.effectivePermissions || fallbackProfile.permissions,
        presidentialGrant: Boolean(fromServer?.presidentialGrant),
        isCustomized: Boolean(fromServer?.isCustomized),
        updatedAt: fromServer?.updatedAt || null,
        updatedByName: fromServer?.updatedByName || null,
      }
    })
  }, [rbacMatrix])

  const activeRole = useMemo(
    () => rolesList.find((r) => r.roleCode === selectedRoleCode) || rolesList[0],
    [rolesList, selectedRoleCode]
  )

  const isEditingActiveRole = Boolean(draftEdit && activeRole && draftEdit.roleCode === activeRole.roleCode)
  const draftPerms = isEditingActiveRole
    ? draftEdit.permissions
    : (activeRole?.effectivePermissions || {})
  const draftPresidentialGrant = isEditingActiveRole
    ? draftEdit.presidentialGrant
    : Boolean(activeRole?.presidentialGrant)
  const dirty = isEditingActiveRole

  const groupedCatalog = useMemo(() => {
    const isAdviser = activeRole?.roleCode === 'ADVISER'
    const groups = {}
    for (const item of PERMISSION_CATALOG) {
      if (item.adviserOnly && !isAdviser) continue
      if (!groups[item.group]) groups[item.group] = []
      groups[item.group].push(item)
    }
    return GROUP_ORDER.filter((g) => groups[g]?.length > 0).map((groupName) => ({
      groupName,
      items: groups[groupName],
    }))
  }, [activeRole?.roleCode])

  function handleSelectRole(roleCode) {
    setSelectedRoleCode(roleCode)
    setDraftEdit(null)
  }

  function handleTogglePermission(permKey) {
    if (!canManageRbac || !activeRole) return
    if (activeRole.isPresident && PRESIDENT_LOCKED_PERMISSIONS.includes(permKey)) return
    setDraftEdit((prev) => {
      const basePerms =
        prev && prev.roleCode === activeRole.roleCode
          ? prev.permissions
          : { ...activeRole.effectivePermissions }
      const baseGrant =
        prev && prev.roleCode === activeRole.roleCode
          ? prev.presidentialGrant
          : Boolean(activeRole.presidentialGrant)
      return {
        roleCode: activeRole.roleCode,
        permissions: { ...basePerms, [permKey]: !basePerms[permKey] },
        presidentialGrant: baseGrant,
      }
    })
  }

  async function handleTogglePresidentialGrant() {
    if (!canManageRbac || !activeRole || activeRole.isPresident || !organizationId) return
    const nextGrant = !draftPresidentialGrant
    setSaving(true)
    const nextPermissions = { ...draftPerms }
    if (nextGrant) {
      for (const key of PRESIDENTIAL_DELEGABLE_PERMISSIONS) {
        nextPermissions[key] = true
      }
    } else {
      for (const key of PRESIDENTIAL_DELEGABLE_PERMISSIONS) {
        nextPermissions[key] = Boolean(activeRole.defaultPermissions?.[key])
      }
    }

    const result = await onSaveRolePermissions?.(organizationId, activeRole.roleCode, {
      presidential_grant: nextGrant,
      permissions: nextPermissions,
    })
    setSaving(false)
    if (result?.ok) {
      showToast(
        nextGrant
          ? `Granted President-level authority to ${activeRole.title}.`
          : `Revoked President-level authority from ${activeRole.title} and restored default permissions.`,
        'success'
      )
      setDraftEdit(null)
    } else {
      showToast(result?.error || 'Unable to update Presidential delegation.', 'error')
    }
  }

  async function handleSaveChanges() {
    if (!canManageRbac || !activeRole || !organizationId) return
    setSaving(true)
    const result = await onSaveRolePermissions?.(organizationId, activeRole.roleCode, {
      presidential_grant: draftPresidentialGrant,
      permissions: draftPerms,
    })
    setSaving(false)
    if (result?.ok) {
      showToast(`Saved RBAC permissions for ${activeRole.title}.`, 'success')
      setDraftEdit(null)
    } else {
      showToast(result?.error || 'Unable to save role permissions.', 'error')
    }
  }

  async function handleResetRole() {
    if (!canManageRbac || !activeRole || !organizationId) return
    setSaving(true)
    const result = await onSaveRolePermissions?.(organizationId, activeRole.roleCode, {
      reset_to_default: true,
    })
    setSaving(false)
    if (result?.ok) {
      showToast(`Reset ${activeRole.title} permissions to default configuration.`, 'success')
      setDraftEdit(null)
    } else {
      showToast(result?.error || 'Unable to reset permissions.', 'error')
    }
  }

  const enabledCount = Object.entries(draftPerms).filter(([key, val]) => {
    if (!val) return false
    const item = PERMISSION_CATALOG.find((p) => p.key === key)
    if (item?.adviserOnly && !activeRole?.isAdviser) return false
    return true
  }).length

  return (
    <Card className="rbac-manager-card">
      <div className="section-heading rbac-manager-header">
        <div>
          <h3>Role-Based Access Control (RBAC) — {organizationName}</h3>
          <p className="muted-copy">
            {canManageRbac
              ? 'Configure permissions per hierarchy role (including Faculty Adviser), grant President-level authority to specific tiers, or revoke access at any time.'
              : 'Live permission matrix configured for this organization. Only the President or Student Affairs Admin can modify role permissions.'}
          </p>
        </div>
        <Badge tone={canManageRbac ? 'crimson' : 'neutral'}>
          {canManageRbac ? 'RBAC Manager Active' : 'Read-Only View'}
        </Badge>
      </div>

      <div className="rbac-role-tabs" role="tablist" aria-label="Organization hierarchy roles">
        {rolesList.map((roleItem) => {
          const isSelected = roleItem.roleCode === activeRole?.roleCode
          return (
            <button
              aria-selected={isSelected}
              className={`rbac-role-tab${isSelected ? ' active' : ''}`}
              key={roleItem.roleCode}
              onClick={() => handleSelectRole(roleItem.roleCode)}
              role="tab"
              type="button"
            >
              <span className="rbac-role-tab-tier">
                {roleItem.isAdviser ? 'Tier 0' : `Tier ${roleItem.rank}`}
              </span>
              <strong>{roleItem.title}</strong>
              <span className="rbac-role-tab-badges">
                {roleItem.presidentialGrant && !roleItem.isPresident && (
                  <span className="rbac-mini-tag rbac-mini-tag-gold">Delegated</span>
                )}
                {roleItem.isCustomized && !roleItem.presidentialGrant && (
                  <span className="rbac-mini-tag">Custom</span>
                )}
              </span>
            </button>
          )
        })}
      </div>

      {activeRole && (
        <div className="rbac-role-panel">
          <div className="rbac-role-summary-bar">
            <div>
              <div className="badge-row" style={{ marginBottom: '4px' }}>
                <Badge tone={activeRole.isAdviser ? 'warning' : activeRole.isPresident ? 'crimson' : 'neutral'}>
                  {activeRole.tierLabel}
                </Badge>
                <Badge tone="success">{enabledCount} permissions enabled</Badge>
                {activeRole.presidentialGrant && !activeRole.isPresident && (
                  <Badge tone="warning">President-Level Authority Granted</Badge>
                )}
                {activeRole.isCustomized && <Badge tone="neutral">Customized</Badge>}
              </div>
              <p className="muted-copy" style={{ margin: '4px 0 0' }}>
                {OFFICER_POSITION_PROFILES[activeRole.roleCode]?.summary}
              </p>
              {activeRole.updatedAt && (
                <small className="muted-copy">
                  Last updated {new Date(activeRole.updatedAt).toLocaleString()}
                  {activeRole.updatedByName ? ` by ${activeRole.updatedByName}` : ''}
                </small>
              )}
            </div>

            {canManageRbac && (
              <div className="rbac-role-actions">
                {!activeRole.isPresident && (
                  <Button
                    disabled={saving}
                    onClick={handleTogglePresidentialGrant}
                    size="sm"
                    variant={draftPresidentialGrant ? 'danger' : 'primary'}
                  >
                    {draftPresidentialGrant
                      ? 'Revoke President-Level Authority'
                      : 'Grant President-Level Authority'}
                  </Button>
                )}
                <Button
                  disabled={saving || !activeRole.isCustomized}
                  onClick={handleResetRole}
                  size="sm"
                  variant="secondary"
                >
                  Reset to Default
                </Button>
                <Button
                  disabled={saving || !dirty}
                  onClick={handleSaveChanges}
                  size="sm"
                  variant="primary"
                >
                  {saving ? 'Saving...' : 'Save Permissions'}
                </Button>
              </div>
            )}
          </div>

          <div className="rbac-groups-grid">
            {groupedCatalog.map(({ groupName, items }) => (
              <div className="rbac-group-box" key={groupName}>
                <h4 className="rbac-group-title">{groupName}</h4>
                <div className="rbac-perm-list">
                  {items.map((item) => {
                    const checked = Boolean(draftPerms[item.key])
                    const isLocked = activeRole.isPresident && PRESIDENT_LOCKED_PERMISSIONS.includes(item.key)
                    const isDefault = Boolean(activeRole.defaultPermissions?.[item.key])
                    const isChangedFromDefault = checked !== isDefault
                    return (
                      <label
                        className={`rbac-perm-row${!canManageRbac || isLocked ? ' is-disabled' : ''}${checked ? ' is-enabled' : ''}`}
                        key={item.key}
                      >
                        <input
                          checked={checked}
                          disabled={!canManageRbac || isLocked || saving}
                          onChange={() => handleTogglePermission(item.key)}
                          type="checkbox"
                        />
                        <div className="rbac-perm-copy">
                          <div className="rbac-perm-title-row">
                            <strong>{item.label}</strong>
                            {isLocked && <span className="rbac-mini-tag">Locked</span>}
                            {!isLocked && isChangedFromDefault && (
                              <span className="rbac-mini-tag rbac-mini-tag-gold">
                                {checked ? 'Granted' : 'Restricted'}
                              </span>
                            )}
                          </div>
                          <span>{item.description}</span>
                        </div>
                      </label>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  )
}

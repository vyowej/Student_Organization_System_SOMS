/**
 * StudentOrganizationsPage.jsx
 *
 * Public Organizations Directory (`/organizations`) — full accredited organization
 * directory with live search, category filter, and dynamic active counter.
 */
import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useOutletContext, useSearchParams } from 'react-router-dom'
import Badge from '../components/ui/Badge.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import FilterSelect from '../components/ui/FilterSelect.jsx'
import Icon from '../components/ui/Icon.jsx'
import PageHeader from '../components/layout/PageHeader.jsx'
import SearchBar from '../components/ui/SearchBar.jsx'
import { usePortalData } from '../context/usePortalData.js'
import { organizationCategories, studentOrganizations } from '../data/studentEvents.js'
import { ORGANIZATION_MEMBERSHIP_TYPES, getMembershipTypeMeta } from '../data/organizationTypes.js'

const EMPTY_ORGANIZATIONS = []

function getDirectoryPageSize() {
  if (typeof window === 'undefined') return 10
  if (window.innerWidth <= 640) return 4
  if (window.innerWidth < 1024) return 6
  return 10
}

function getVisiblePageNumbers(currentPage, totalPages) {
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1)
  }
  const pages = new Set([1, totalPages, currentPage - 1, currentPage, currentPage + 1])
  const sorted = [...pages].filter((p) => p >= 1 && p <= totalPages).sort((a, b) => a - b)
  const result = []
  sorted.forEach((page, index) => {
    if (index > 0 && page - sorted[index - 1] > 1) {
      result.push('ellipsis')
    }
    result.push(page)
  })
  return result
}

export default function StudentOrganizationsPage() {
  const { pathname } = useLocation()
  const isStudentPortal = pathname.startsWith('/student')
  const homePath = isStudentPortal ? '/student/dashboard' : '/'
  const orgsBasePath = isStudentPortal ? '/student/organizations' : '/organizations'
  const outletContext = useOutletContext() || {}
  const portalData = usePortalData()
  const adminOrganizations = outletContext.adminOrganizations || portalData?.adminOrganizations || EMPTY_ORGANIZATIONS
  const adminSettings = outletContext.adminSettings || portalData?.adminSettings || null

  const [searchParams] = useSearchParams()
  const urlQuery = searchParams.get('q') ?? ''

  const [prevUrlQuery, setPrevUrlQuery] = useState(urlQuery)
  const [search, setSearch] = useState(urlQuery)
  const [category, setCategory] = useState('All')
  const [membershipTypeFilter, setMembershipTypeFilter] = useState('All')
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(getDirectoryPageSize)

  if (urlQuery !== prevUrlQuery) {
    setPrevUrlQuery(urlQuery)
    setSearch(urlQuery)
    setCurrentPage(1)
  }

  useEffect(() => {
    const handleResize = () => {
      const nextSize = getDirectoryPageSize()
      setPageSize((prev) => (prev === nextSize ? prev : nextSize))
    }
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  const visibleOrganizations = useMemo(() => {
    const currentOrganizations = new Map(studentOrganizations.map((organization) => [organization.id, organization]))
    adminOrganizations.forEach((organization) => {
      if (organization.status === 'ACTIVE') currentOrganizations.set(organization.id, organization)
      else currentOrganizations.delete(organization.id)
    })
    return [...currentOrganizations.values()]
  }, [adminOrganizations])

  const categoryOptions = useMemo(() => {
    const fromSettings = (adminSettings?.organizationCategories || []).filter((c) => c !== 'All')
    const fromDefaults = organizationCategories.filter((c) => c !== 'All')
    const fromOrgs = visibleOrganizations.map((o) => o.category).filter(Boolean)
    const combined = ['All', ...fromSettings, ...fromDefaults, ...fromOrgs]
    return [...new Set(combined)]
  }, [adminSettings?.organizationCategories, visibleOrganizations])

  const filteredOrganizations = useMemo(() => {
    const query = search.trim().toLowerCase()
    return visibleOrganizations.filter((organization) => {
      const matchesCategory = category === 'All' ||
        String(organization.category || '').trim().toLowerCase() === category.trim().toLowerCase()
      const matchesType = membershipTypeFilter === 'All' ||
        String(organization.membershipType || 'WIDE').toUpperCase() === membershipTypeFilter
      const searchableText = `${organization.name} ${organization.acronym} ${organization.category} ${organization.college} ${organization.description} ${organization.adviser} ${getMembershipTypeMeta(organization.membershipType).label}`.toLowerCase()
      return matchesCategory && matchesType && (!query || searchableText.includes(query))
    })
  }, [category, membershipTypeFilter, search, visibleOrganizations])

  const totalPages = Math.max(1, Math.ceil(filteredOrganizations.length / pageSize))
  const safePage = Math.min(currentPage, totalPages)
  const startIndex = (safePage - 1) * pageSize
  const paginatedOrganizations = filteredOrganizations.slice(startIndex, startIndex + pageSize)
  const visiblePageNumbers = getVisiblePageNumbers(safePage, totalPages)

  function handleSearchChange(value) {
    setSearch(value)
    setCurrentPage(1)
  }

  function handleCategoryChange(value) {
    setCategory(value)
    setCurrentPage(1)
  }

  function handlePageChange(nextPage) {
    const clamped = Math.max(1, Math.min(totalPages, nextPage))
    setCurrentPage(clamped)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <div className="student-organizations-page">
      <PageHeader
        breadcrumbs={[
          { label: isStudentPortal ? 'Student Dashboard' : 'Home', to: homePath },
          { label: 'Organizations Directory' },
        ]}
        description="Browse all accredited university, college, and departmental organizations across WMSU."
        title="Campus Organizations Directory"
      />

      <div className="directory-toolbar">
        <SearchBar
          label="Search organizations"
          onChange={handleSearchChange}
          placeholder="Search organizations or colleges…"
          value={search}
        />
        <FilterSelect label="Category" onChange={handleCategoryChange} options={categoryOptions} value={category} />
        <FilterSelect
          label="Org Type"
          onChange={(val) => {
            setMembershipTypeFilter(val)
            setCurrentPage(1)
          }}
          options={[
            { value: 'All', label: 'All Types' },
            ...ORGANIZATION_MEMBERSHIP_TYPES.map((t) => ({ value: t.code, label: t.label })),
          ]}
          value={membershipTypeFilter}
        />
        {(category !== 'All' || membershipTypeFilter !== 'All' || search) && (
          <button
            className="directory-toolbar-reset"
            onClick={() => {
              setCategory('All')
              setMembershipTypeFilter('All')
              setSearch('')
              setCurrentPage(1)
            }}
            type="button"
          >
            Clear
          </button>
        )}
      </div>

      <div aria-live="polite" className="organization-results-label">
        {filteredOrganizations.length > 0 ? (
          <>
            Showing <strong>{startIndex + 1}–{Math.min(startIndex + pageSize, filteredOrganizations.length)}</strong> of{' '}
            <strong>{filteredOrganizations.length}</strong> active{' '}
            {filteredOrganizations.length === 1 ? 'organization' : 'organizations'} ({pageSize} per page)
          </>
        ) : (
          <>
            <strong>0</strong> active organizations
          </>
        )}
        {visibleOrganizations.length !== filteredOrganizations.length ? ` (of ${visibleOrganizations.length} total)` : ''}
      </div>

      {filteredOrganizations.length > 0 ? (
        <>
          <div className="organization-directory-grid">
            {paginatedOrganizations.map((organization, index) => (
            <article className="organization-directory-card" key={organization.id} style={{ '--organization-index': index }}>
              <div className="organization-card-heading">
                <div aria-hidden="true" className={`organization-directory-avatar organization-avatar-${organization.color || 'crimson'}`}>
                  {organization.logo ? (
                    <img
                      alt={`${organization.acronym || organization.name} logo`}
                      src={organization.logo}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit' }}
                    />
                  ) : (
                    organization.acronym || organization.name.slice(0, 3).toUpperCase()
                  )}
                </div>
                <div className="organization-card-title">
                  <h2>{organization.name}</h2>
                  <span>{organization.acronym}</span>
                </div>
                <div className="organization-card-badges">
                  <Badge tone="crimson">{organization.category}</Badge>
                  <Badge tone={getMembershipTypeMeta(organization.membershipType).tone}>
                    {getMembershipTypeMeta(organization.membershipType).shortLabel}
                  </Badge>
                </div>
              </div>
              <p className="organization-card-description">{organization.description}</p>
              <div className="organization-card-meta">
                <span><small>Faculty adviser</small><strong>{organization.adviser}</strong></span>
                <span><small>Active members</small><strong>{organization.activeMembers ?? organization.memberCount ?? 0}</strong></span>
              </div>
              <Link className="button button-secondary organization-view-button" to={`${orgsBasePath}/${organization.id}`}>
                View Organization <Icon name="arrow-right" size={13} />
              </Link>
            </article>
            ))}
          </div>

          {totalPages > 1 && (
            <nav aria-label="Organizations directory pages" className="directory-pagination">
              <button
                className="button button-secondary button-sm"
                disabled={safePage <= 1}
                onClick={() => handlePageChange(safePage - 1)}
                type="button"
              >
                <Icon name="chevron-left" size={14} /> Previous
              </button>
              <div className="directory-pagination-pages">
                {visiblePageNumbers.map((item, idx) =>
                  item === 'ellipsis' ? (
                    <span className="directory-pagination-ellipsis" key={`ellipsis-${idx}`}>…</span>
                  ) : (
                    <button
                      aria-current={item === safePage ? 'page' : undefined}
                      className={`button button-sm ${item === safePage ? 'button-primary' : 'button-secondary'}`}
                      key={item}
                      onClick={() => handlePageChange(item)}
                      type="button"
                    >
                      {item}
                    </button>
                  ),
                )}
              </div>
              <button
                className="button button-secondary button-sm"
                disabled={safePage >= totalPages}
                onClick={() => handlePageChange(safePage + 1)}
                type="button"
              >
                Next <Icon name="arrow-right" size={14} />
              </button>
            </nav>
          )}
        </>
      ) : (
        <EmptyState
          description="Try another search term or choose a different category."
          title="No organizations found"
        />
      )}
    </div>
  )
}

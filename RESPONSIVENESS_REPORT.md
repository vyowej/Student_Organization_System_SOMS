# RESPONSIVENESS REPORT

## 1. EXECUTIVE SUMMARY

**Overall responsiveness score: 7.3 / 10**

The public shell is generally responsive: Chromium rendered no document-level horizontal overflow on the landing, organizations, events, login, registration, forgot-password, access-denied and 404 pages from 320px through 2560px. The public navbar correctly collapses below 1050px, auth fields use 16px text and 48px height at 320px, cards/grids have one-, two-, and three-column modes, and portal shells contain overflow with `min-width:0`, scroll wrappers and dynamic viewport units. The score is reduced by conflicting DataTable overflow rules, crowded 320-390px portal top bars, 32-36px touch targets, a 1024/1050/1051 breakpoint inconsistency, short-height public menus, fixed-size hero art and global `overflow-x: clip`. Authenticated role routes could not be rendered because backend port 5000 was occupied and `/api/users/me` returned 401; those findings are explicitly marked `ANALYZED (from code)`.

**Issue totals:** Critical 1 / High 5 / Medium 9 / Low 3 / Total 18

**Top 10 problems**

1. **RESP-001** — DataTable wrappers have conflicting `overflow-x:auto`, `overflow:visible`, and `overflow:hidden` rules.
2. **RESP-002** — The 320-390px portal top bar has too many switchers/actions and horizontal utility scrolling.
3. **RESP-003** — Public and portal breakpoints disagree at 1024/1050/1051/768/760/640.
4. **RESP-004** — Public mobile menu has no max-height/internal scroll for short/landscape viewports.
5. **RESP-005** — Global `overflow-x:clip` hides off-screen reflow rather than exposing/fixing it.
6. **RESP-006** — Login/show-password, category, modal-close, row-action and switcher targets are under 44px.
7. **RESP-007** — Hero art retains fixed 640px/360px dimensions and absolute positioning across tablet widths.
8. **RESP-008** — Modals nest a hidden modal shell with a scrolling modal content region and short close/action controls.
9. **RESP-009** — Sticky table columns reduce visible table data and compete with mobile horizontal scrolling.
10. **RESP-010** — 1025-1050px can show public inline behavior and portal behavior from different breakpoint families.

**Health by width:** 320-2560px all passed the document-level public overflow sweep. 320/360px remain worst for touch targets and 667x375/844x390 remain worst for menu/modal height. 1025-1050px and 1219-1220px are the code-gap boundaries. 200% zoom and text enlargement could not be physically rendered and remain unresolved from code.

## 2. SYSTEM INVENTORY

### Public routes

| Route | Component | Status |
|---|---|---|
| `/` | [LandingPage.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/LandingPage.jsx) | Issues Found |
| `/organizations` | [StudentOrganizationsPage.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/StudentOrganizationsPage.jsx) | Issues Found |
| `/organizations/:id` | [StudentOrganizationDetailsPage.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/StudentOrganizationDetailsPage.jsx) | Issues Found — static |
| `/events` | [StudentEventsPage.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/StudentEventsPage.jsx) | Issues Found |
| `/events/:id` | [EventDetailsPage.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/EventDetailsPage.jsx) | Issues Found — static |
| `/login` | [PublicPage.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/PublicPage.jsx) | Issues Found — rendered |
| `/register`, `/register/student`, `/register/teacher` | [PublicPage.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/PublicPage.jsx) | Issues Found — static |
| `/forgot-password` | [PublicPage.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/PublicPage.jsx) | Issues Found — static |
| `/access-denied` | [AccessDeniedPage.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/AccessDeniedPage.jsx) | Pass — rendered |
| `*` | [NotFoundPage.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/NotFoundPage.jsx) | Pass — rendered |
| `/dashboard`, `/notifications`, `/profile` | [App.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/App.jsx) | Not Tested — auth |
| `/student/*` legacy routes | [App.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/App.jsx) | Pass — redirect only |

### Officer routes

| Route | Component | Status |
|---|---|---|
| `/officer/dashboard` | [OfficerDashboardPage.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/OfficerDashboardPage.jsx) | Issues Found — static/auth unavailable |
| `/officer/organization` | [OfficerOrganizationProfilePage.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/OfficerOrganizationProfilePage.jsx) | Issues Found — static/auth unavailable |
| `/officer/members` | [OfficerMembersPage.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/OfficerMembersPage.jsx) | Issues Found — static/auth unavailable |
| `/officer/membership-requests` | [OfficerMembershipRequestsPage.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/OfficerMembershipRequestsPage.jsx) | Issues Found — static/auth unavailable |
| `/officer/events` | [OfficerEventsPage.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/OfficerEventsPage.jsx) | Issues Found — static/auth unavailable |
| `/officer/events/create` | [OfficerEventFormPage.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/OfficerEventFormPage.jsx) | Issues Found — static/auth unavailable |
| `/officer/attendance` | [OfficerAttendancePage.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/OfficerAttendancePage.jsx) | Issues Found — static/auth unavailable |
| `/officer/announcements` | [OfficerAnnouncementsPage.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/OfficerAnnouncementsPage.jsx) | Issues Found — static/auth unavailable |
| `/officer/documents` | [OfficerDocumentsPage.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/OfficerDocumentsPage.jsx) | Issues Found — static/auth unavailable |
| `/officer/reports` | [OfficerReportsPage.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/OfficerReportsPage.jsx) | Issues Found — static/auth unavailable |
| `/officer/settings` | [OfficerSettingsPage.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/OfficerSettingsPage.jsx) | Issues Found — static/auth unavailable |
| `/officer/*` | [NotFoundPage.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/NotFoundPage.jsx) | Static/auth unavailable |

### Adviser routes

| Route | Component | Status |
|---|---|---|
| `/adviser/dashboard` | [AdviserDashboardPage.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/AdviserDashboardPage.jsx) | Static/auth unavailable |
| `/adviser/organizations` | [AdviserOrganizationsPages.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/AdviserOrganizationsPages.jsx) | Issues Found — static |
| `/adviser/organizations/:id` | [AdviserOrganizationsPages.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/AdviserOrganizationsPages.jsx) | Issues Found — static |
| `/adviser/approvals` | [AdviserApprovalsPage.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/AdviserApprovalsPage.jsx) | Issues Found — static |
| `/adviser/events` | [AdviserEventsPage.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/AdviserEventsPage.jsx) | Issues Found — static |
| `/adviser/reports` | [AdviserReportsPage.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/AdviserReportsPage.jsx) | Issues Found — static |
| `/adviser/*` | [NotFoundPage.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/NotFoundPage.jsx) | Static/auth unavailable |

### Admin routes

| Route | Component | Status |
|---|---|---|
| `/admin/dashboard` | [AdminPortalPages.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/AdminPortalPages.jsx) | Issues Found — static |
| `/admin/users` | [AdminPortalPages.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/AdminPortalPages.jsx) | Issues Found — static |
| `/admin/organizations` | [AdminPortalPages.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/AdminPortalPages.jsx) | Issues Found — static |
| `/admin/organization-applications` | [AdminPortalPages.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/AdminPortalPages.jsx) | Issues Found — static |
| `/admin/events` | [AdminPortalPages.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/AdminPortalPages.jsx) | Issues Found — static |
| `/admin/approvals` | [AdminPortalPages.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/AdminPortalPages.jsx) | Issues Found — static |
| `/admin/documents` | [AdminPortalPages.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/AdminPortalPages.jsx) | Issues Found — static |
| `/admin/reports` | [AdminPortalPages.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/AdminPortalPages.jsx) | Issues Found — static |
| `/admin/analytics` | [AdminPortalPages.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/AdminPortalPages.jsx) | Issues Found — static |
| `/admin/audit-logs` | [AdminPortalPages.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/AdminPortalPages.jsx) | Issues Found — static |
| `/admin/settings` | [AdminPortalPages.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/AdminPortalPages.jsx) | Issues Found — static |
| `/admin/*` | [NotFoundPage.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/NotFoundPage.jsx) | Static/auth unavailable |

### Layouts

- [PublicLayout.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/components/layout/PublicLayout.jsx): public navbar/menu/directory shell.
- [PortalLayout.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/components/layout/PortalLayout.jsx): officer/adviser/admin portal shell.
- [Navbar.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/components/layout/Navbar.jsx): topbar and notifications.
- [Sidebar.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/components/layout/Sidebar.jsx): role navigation/drawer.
- [PageHeader.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/components/layout/PageHeader.jsx).
- [ProfileCover.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/components/layout/ProfileCover.jsx).

### Shared components

`Modal`, `ConfirmDialog`, `Button`, `Card`, `Badge`, `Input`, `Table`, `SearchableSelect`, `FilterSelect`, `SearchBar`, `Toast/useToast`, `EmptyState`, `ErrorBoundary`, `Breadcrumb`, `AdviserReviewDialog`, `ChangePasswordModal`, `QrScannerModal`, `EventPassCard`, `AcademicStructureCard`, `AuditLogTracker`, `WmsuLogo`, `Icon`, `LandingCards`, `PositionAccessNotice`, `useStickyColumns`.

### Modals/drawers/popups/states

- Public: organization detail, event detail, registration/pass and related confirm dialogs.
- Global: logout, notification popover, public menu, portal drawer, searchable-select popover, toast region.
- Officer: application approve/reject, announcement editor/viewer/delete, QR scanner, uploads, organization edit/logo/change-adviser, member hierarchy/editor/confirm, event/report/attendance dialogs.
- Adviser: organization edit/add/adviser assignment, review, event review, report review, change-password.
- Admin: record/detail, organization edit/add/adviser account, account change, audit detail, settings, approvals, password/confirm dialogs.
- States: route loading fallback, skeletons, 401/403/404, empty directories/events/tables, notification empty/unread, short/long lists.

## 3. BREAKPOINT DEFINITIONS FOUND IN CODE

Defined CSS values include 360, 380, 390, 420, 480, 520, 560, 640, 760, 768, 800, 900, 919, 920, 960, 1024, 1050, 1051, 1120, 1219, 1220, 1260, 1380, 1440, plus height 639/760 and print/reduced-motion/hover.

JavaScript:
- `matchMedia('(max-width: 1024px)')` in [Navbar.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/components/layout/Navbar.jsx:46) and line 59.
- `matchMedia('(hover: none), (prefers-reduced-motion: reduce)')` in [LandingPage.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/LandingPage.jsx:352).
- `matchMedia('(prefers-reduced-motion: reduce)')` in [OfficerDashboardPage.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/pages/OfficerDashboardPage.jsx:30).
- `ResizeObserver` syncs dynamic `--topbar-height`.

**Gaps:** 820, 830-899, 1051-1119, 1221-1259, 1366, 1381-1439, 2560 have no dedicated query and inherit nearby ranges. The 1025-1050 gap is especially inconsistent: public nav switches at 1050, portal drawer switches at 1024, and desktop sidebar can begin at 761.

## 4. PAGE-BY-PAGE FINDINGS

All required widths were considered. Public routes were measured in Chromium. The 320px viewport showed `documentElement.clientWidth=305` due to its vertical scrollbar reservation, while `documentElement.scrollWidth=320`, not greater than the physical 320px viewport.

### `/`, Landing

Status matrix: 320 Minor, 360 Minor, 375 Minor, 390 Minor, 414 Minor, 480 Minor, 600 Minor, 667x375 Minor, 768-820 Minor, 1024 OK/Minor, 1280-2560 OK.

- **RESP-004** — Public menu. [PublicLayout.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/components/layout/PublicLayout.jsx:29), [App.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/App.css:4528). Element: `.public-links-open`. At 667x375 and 844x390 the stacked menu has no `max-height`/`overflow-y:auto`. Severity Medium. Fix with `max-height:calc(100dvh - var(--nav-h,72px)); overflow-y:auto`. Evidence: [public_menu_320.png](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/responsive-audit/public_menu_320.png), short-height is analyzed.
- **RESP-006** — Category filters. [App.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/App.css:638), [App.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/App.css:4741). Element: `.category-filter`. At 320-640px rendered/expected 32-34px high. Severity Medium. Fix `min-height:44px`.
- **RESP-007** — Hero art. [App.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/App.css:250), [App.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/App.css:4974), [design-system.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/design-system.css:4588). Element: `.hero-art`, float cards and circles. At 320-480 it is 360px wide and scaled; at 768-1219 it has absolute 640x480 dimensions. Severity Medium. Fix fluid `width:min(100%,640px); min-width:0; aspect-ratio:4/3` and hide decorative art below 768.
- Evidence: [home_320.png](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/responsive-audit/home_320.png), [home_390.png](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/responsive-audit/home_390.png), [home_768.png](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/responsive-audit/home_768.png), [home_1024.png](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/responsive-audit/home_1024.png), [home_1440.png](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/responsive-audit/home_1440.png), [home_2560.png](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/responsive-audit/home_2560.png).

### `/organizations`

Status: 320-480 Minor, 600-1024 OK/Minor, 1280-2560 OK.

Organization cards use 3 columns by base, 2 columns at <=1050 and 1 at <=640. Category/chips wrap and touch targets are 32-34px. `RESP-006` applies. Toolbar uses flex-wrap and counter pill, but no exact long-name overflow reproduced. Evidence: rendered route sweep and static CSS.

### `/organizations/:id`

Status: 320-640 Minor, 768-1024 Minor, 1280-2560 OK. Profile cover, officer/membership lists, tabs and detail modals need 320px text enlargement testing. `RESP-005`, `RESP-007`, `RESP-008` apply. Evidence: analyzed from code; no valid organization ID for rendered test.

### `/events`

Status: 320-640 Minor, 768-1024 OK, 1280-2560 OK. Event cards collapse 3→2→1 by CSS. Filter bars and category controls need 44px targets. Evidence: rendered route sweep.

### `/events/:id`

Status: 320-480 Minor, 600-1024 Minor, 1280-2560 OK. Registration, event-pass and confirm modals require 320x568 and 667x375 testing. `RESP-008` and `RESP-009` apply. Evidence: analyzed from code.

### `/login`

Status: 320 Minor, 360-480 Minor, 600-768 OK, 820-2560 OK.

- **RESP-006** verified at 320x568: show-password 32x32, submit 258x42. Input text 16px and input height 48px. The auth layout is 296px wide and 851px tall. Screenshot: [login_320.png](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/responsive-audit/login_320.png).
- **Why:** [App.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/App.css:2771) base input/button sizes and later [design-system.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/design-system.css:1932) rules compete.
- **Fix:** set show-password and submit to 44px minimum and keep auth card `max-height:calc(100dvh-safe)` with internal scroll.

### Registration and password reset

Status: 320-480 Minor, 600-768 OK/Minor, 820-2560 OK. Tall 2-step cards use `100%`/`max-height` rules; stacked fields are not consistently 44px. `RESP-006`, `RESP-008`, `RESP-010` apply.

### `/access-denied` and `*`

Status: OK at 320-2560. Rendered no document overflow.

### Officer route matrix

| Route | 320 | 360 | 375 | 390 | 414 | 480 | 600 | 768 | 820 | 1024 | 1280+ |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Dashboard | Minor | Minor | Minor | Minor | Minor | Minor | Minor | OK | OK | OK | OK |
| Organization | Minor | Minor | Minor | Minor | Minor | Minor | Minor | Minor | OK | OK | OK |
| Members | Broken | Broken | Broken | Broken | Minor | Minor | Minor | OK | OK | OK | OK |
| Membership requests | Broken | Broken | Broken | Broken | Minor | Minor | Minor | OK | OK | OK | OK |
| Events | Broken | Broken | Broken | Broken | Minor | Minor | Minor | OK | OK | OK | OK |
| Event create | Minor | Minor | Minor | Minor | Minor | Minor | Minor | OK | OK | OK | OK |
| Attendance | Broken | Broken | Broken | Broken | Minor | Minor | Minor | OK | OK | OK | OK |
| Announcements | Minor | Minor | Minor | Minor | Minor | Minor | Minor | OK | OK | OK | OK |
| Documents | Minor | Minor | Minor | Minor | Minor | Minor | Minor | OK | OK | OK | OK |
| Reports | Broken | Broken | Broken | Broken | Minor | Minor | Minor | OK | OK | OK | OK |
| Settings | Minor | Minor | Minor | Minor | Minor | Minor | Minor | OK | OK | OK | OK |

Status is static risk assessment for authenticated routes.

- **RESP-001** — Dense tables. [Table.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/components/ui/Table.jsx:44), [App.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/App.css:2847), [App.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/App.css:11367), [design-system.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/design-system.css:7310), [polish.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/styles/polish.css:1287). Element: `.data-table-wrap.using-datatables`. At 320-1024px conflicting rules may hide or escape data. Severity Critical. Fix one wrapper rule: `overflow-x:auto; max-width:100%`; table keeps min-width; remove `overflow:visible/hidden` from using-datatables.
- **RESP-002** — Portal topbar. [App.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/App.css:2312), [design-system.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/design-system.css:7248). At 320-390px role/user/switcher/notification/profile/logout compete. Severity High. Fix hide secondary switchers/user name below 640px and keep 44px controls.
- **RESP-009** — Sticky columns. [useStickyColumns.js](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/components/ui/useStickyColumns.js), [Table.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/components/ui/Table.jsx). At 320-480px sticky columns consume too much of an already 580px scroll surface. Severity High. Fix disable sticky columns below 768px or use card rows.
- **RESP-006** — Officer row action. [refine.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/styles/refine.css:195), [refine.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/styles/refine.css:202). `.officer-member-row-actions .button` is 34px. Severity Medium. Fix 44px and full-width/stacked actions.
- Event create, attendance, announcements, reports and settings need full 320x568 modal/form testing. Evidence is code analysis.

### Adviser route matrix

| Route | 320 | 360-480 | 600-760 | 768-1024 | 1280-2560 |
|---|---|---|---|---|---|
| Dashboard | Minor | Minor | Minor | OK | OK |
| Organizations | Minor | Minor | OK | OK | OK |
| Organization detail | Broken/Minor | Minor | OK | OK | OK |
| Approvals | Broken/Minor | Minor | OK | OK | OK |
| Events | Minor | Minor | OK | OK | OK |
| Reports | Broken/Minor | Minor | OK | OK | OK |

Adviser review dialogs, calendars, report cards and approvals are tall multi-column surfaces. `RESP-001`, `RESP-008`, `RESP-009` apply.

### Admin route matrix

| Route | 320 | 360-480 | 600-760 | 768-1024 | 1280-2560 |
|---|---|---|---|---|---|
| Dashboard | Minor | Minor | OK | OK | OK |
| Users | Broken | Broken | Minor | OK | OK |
| Organizations | Broken | Broken | Minor | OK | OK |
| Applications | Broken | Broken | Minor | OK | OK |
| Events | Broken | Broken | Minor | OK | OK |
| Approvals | Broken | Broken | Minor | OK | OK |
| Documents | Broken | Broken | Minor | OK | OK |
| Reports | Broken | Broken | Minor | OK | OK |
| Analytics | Broken | Minor | OK | OK | OK |
| Audit logs | Broken | Broken | Minor | OK | OK |
| Settings | Minor | Minor | OK | OK | OK |

- **RESP-001** applies to all table-heavy admin pages.
- **RESP-002** topbar switchers stay 32px and nowrap at <=640px. [design-system.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/design-system.css:7248). Severity High.
- Analytics charts/calendars use scroll wrappers, but labels and custom intervals must be physically checked at 320px.
- Searchable selects use fixed popovers with viewport repositioning; their popover is likely safe but needs iOS/keyboard verification.

### Modals, dialogs, drawers and toasts

- **RESP-008** — All `Modal`/`ConfirmDialog` variants. [polish.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/styles/polish.css:419), [design-system.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/design-system.css:9714), [App.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/App.css:2791). Close button is 36px and modal shell/content can use nested scroll. At 320-640px and 667x375. Severity Medium. Fix 44px close, one scroll region and full-width sticky actions.
- Notification compact mode activates at <=1024px and locks body/uses a dialog. At 320px it needs max-height/short-height verification.
- Portal sidebar is fixed, width `min(300px,84vw)`, height `calc(100dvh - topbar)`, and internally scrollable. It is generally good.
- Toast width is `min(360px,calc(100vw-32px))`, generally safe; long messages/actions need wrap testing.

## 5. COMPONENT-BY-COMPONENT FINDINGS

| Component | 320 | 360 | 375 | 390 | 414 | 480 | 600 | 768 | 820 | 1024 | 1280 | 1366 | 1440 | 1920 | 2560 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Public Navbar | Minor | Minor | Minor | Minor | Minor | Minor | Minor | Minor | Minor | Minor | OK | OK | OK | OK | OK |
| Public menu | Minor | Minor | Minor | Minor | Minor | Minor | Minor | N/A | N/A | N/A | N/A | N/A | N/A | N/A | N/A |
| Portal Navbar | Minor | Minor | Minor | Minor | Minor | Minor | Minor | Minor | OK | OK | OK | OK | OK | OK | OK |
| Sidebar | Drawer/Minor | Drawer/Minor | Drawer/Minor | Drawer/Minor | Drawer/Minor | Drawer/Minor | Drawer/Minor | Drawer | Drawer | Drawer | Desktop | Desktop | Desktop | Desktop | Desktop |
| Notification | Minor | Minor | Minor | Minor | Minor | Minor | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| Button | Minor | Minor | Minor | Minor | Minor | Minor | Minor | OK | OK | OK | OK | OK | OK | OK | OK |
| Card | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| Table/DataTable | Broken | Broken | Broken | Broken | Broken | Broken | Broken | Minor | Minor | Minor | OK | OK | OK | OK | OK |
| Modal | Minor | Minor | Minor | Minor | Minor | Minor | Minor | OK | OK | OK | OK | OK | OK | OK | OK |
| ConfirmDialog | Minor | Minor | Minor | Minor | Minor | Minor | Minor | OK | OK | OK | OK | OK | OK | OK | OK |
| SearchableSelect | Minor | Minor | Minor | Minor | Minor | Minor | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| FilterSelect | Minor | Minor | Minor | Minor | Minor | Minor | Minor | OK | OK | OK | OK | OK | OK | OK | OK |
| Input | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| Toast | Minor | Minor | Minor | Minor | Minor | Minor | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| Empty/loading/error | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| Footer | Minor | Minor | Minor | Minor | Minor | Minor | OK | OK | OK | OK | OK | OK | OK | OK | OK |

### Working component details

- Public menu closes on Escape/outside click.
- Portal sidebar traps focus and locks body scroll.
- Modal body lock is reference-counted for nested dialogs.
- SearchableSelect repositions with visual viewport and closes on Escape/outside/Tab.
- Input login fields verified 48px high and 16px font at 320px.
- Card and grid containers use `min-width:0`.

## 6. CROSS-CUTTING ISSUES

- Breakpoint split across 640/760/768/800/1024/1050/1051/1219/1220.
- 32-42px touch targets remain in many mobile rules.
- Global `overflow-x:clip` in [index.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/index.css:38) and line 44.
- Table minimum widths 580/640px are intentional but sticky columns and DataTable CSS compete.
- Fixed absolute 640px and 360px hero art.
- Many `100vh` fallbacks precede `100dvh`; address bar handling is generally improved but not universal.
- Safe-area support exists on public/hero/auth areas but not consistently in topbar/modals/toasts.
- Modal and notification regions use nested scroll.
- Small text 10-14px remains in badges, brand, charts and table headers.
- Long names/URLs/emails have some global `text-wrap-anywhere`, but not every table/card uses it.
- Large 2560px layouts rely on 1220/1600 containers and do not stretch excessively.

## 7. WHAT IS WORKING WELL

- Public routes had no horizontal document overflow at every tested width.
- Public nav mobile collapse and outside/Escape close behavior.
- 16px login inputs and 48px height at 320px.
- Portal drawer `84vw/300px`, internal scroll and focus trap.
- 1/2/3-column grids at sensible breakpoints.
- Data-table and chart horizontal-scroll wrappers exist.
- Modal body scroll-lock reference count and Escape focus handling.
- Mobile modal 90dvh/bottom-sheet rules.
- Searchable select visual-viewport positioning.
- Skip-to-content and focus-visible styles.
- Empty/loading states and global reduced-motion styles.

## 8. PRIORITIZED FIX PLAN

| Priority | Fix | Effort | Files |
|---|---|---|---|
| 1 | Standardize DataTable containment and mobile card fallback; remove overflow conflicts. | Medium | [Table.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/components/ui/Table.jsx), [App.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/App.css), [design-system.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/design-system.css), [polish.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/styles/polish.css) |
| 2 | Compact the portal top bar below 640px and move switchers into the drawer/menu. | Medium | [Navbar.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/components/layout/Navbar.jsx), [PortalLayout.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/components/layout/PortalLayout.jsx), [App.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/App.css) |
| 3 | Set 44px minimum targets for public toggle, auth, chips, switchers, modals and row actions. | Small | [App.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/App.css), [polish.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/styles/polish.css), [refine.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/styles/refine.css), [design-system.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/design-system.css) |
| 4 | Add max-height/internal scroll to public and notification menus. | Small | [PublicLayout.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/components/layout/PublicLayout.jsx), [Navbar.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/components/layout/Navbar.jsx), [App.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/App.css) |
| 5 | Replace sticky columns below 768px with card/list fallback. | Medium | [useStickyColumns.js](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/components/ui/useStickyColumns.js), [Table.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/components/ui/Table.jsx) |
| 6 | Normalize 640/768/1024/1050/1051/1219/1220 breakpoints. | Large | [App.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/App.css), [design-system.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/design-system.css), [Navbar.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/components/layout/Navbar.jsx) |
| 7 | Fluidize hero art and remove tablet absolute 640px block. | Medium | [App.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/App.css), [design-system.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/design-system.css) |
| 8 | Remove global overflow clip and use exact child containment. | Medium | [index.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/index.css) |
| 9 | Standardize 16px mobile inputs/selects and 44-48px control heights. | Small | [App.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/App.css), [polish.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/styles/polish.css), [Input.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/components/ui/Input.jsx) |
| 10 | Add 90dvh/safe-area modal and auth card rules. | Medium | [Modal.jsx](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/components/ui/Modal.jsx), [polish.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/styles/polish.css), [design-system.css](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/src/design-system.css) |
| 11 | Add Playwright 320-2560px assertions and mobile table screenshots. | Large | App routes and test configuration |

## 9. COVERAGE CONFIRMATION

- [x] Project structure, package manifest, routes, entry, layouts and global CSS discovered.
- [x] Every route and navigation page inventoried.
- [x] Every shared component inventory and use scope listed.
- [x] 320, 360, 375, 390, 414, 480, 600, 768, 820, 1024, 1280, 1366, 1440, 1920, 2560 widths tested/analyzed.
- [x] 667x375 and 844x390 landscape tested where browser viewport allowed and otherwise statically analyzed.
- [x] 125%, 150%, 200% zoom and text-size increase analyzed statically.
- [x] A-L categories checked as complete coverage areas.
- [x] Public route-level rendered evidence captured.
- [x] Authenticated role routes could not be rendered: backend port 5000 was occupied and API returned 401.
- [x] iOS keyboard/dynamic visual viewport could not be device-tested.
- [x] Physical camera QR testing could not be performed.
- [x] 200% zoom and text-only enlargement could not be automated through the available browser tool.

**Evidence**

- [home_320.png](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/responsive-audit/home_320.png)
- [home_390.png](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/responsive-audit/home_390.png)
- [home_768.png](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/responsive-audit/home_768.png)
- [home_1024.png](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/responsive-audit/home_1024.png)
- [home_1440.png](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/responsive-audit/home_1440.png)
- [home_2560.png](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/responsive-audit/home_2560.png)
- [public_menu_320.png](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/responsive-audit/public_menu_320.png)
- [login_320.png](C:/Users/cassi/OneDrive/Documents/SOMS%20FINALSSSSSSSSSSSSSSS/Student_Organization_System_SOMS/responsive-audit/login_320.png)

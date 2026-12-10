import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CANONICAL_PROGRAMS } from '../../data/officerHierarchy.js'

/**
 * Searchable datalist-style combobox for dropdowns with many options
 * (organizations, advisers, programs, colleges, departments, events).
 * Renders its listbox in a portal so it never clips inside modals or cards.
 */
export default function SearchableSelect({
  id,
  name,
  value = '',
  onChange,
  options = [],
  placeholder = 'Type to search and select…',
  emptyOptionLabel = '',
  emptyOptionValue = '',
  emptyMessage = 'No matching options found.',
  clearLabel = 'Clear selection',
  allowClear = true,
  showSearchIcon = true,
  fallbackToPrograms = false,
  required = false,
  disabled = false,
  ariaLabel,
  className = '',
}) {
  const generatedId = useId()
  const inputId = id || generatedId
  const listboxId = `${inputId}-listbox`
  const datalistId = `${inputId}-datalist`
  const containerRef = useRef(null)
  const inputRef = useRef(null)
  const menuRef = useRef(null)

  const normalizedOptions = useMemo(() => {
    const hasProvided = Array.isArray(options) && options.length > 0
    const source = hasProvided ? options : (fallbackToPrograms ? CANONICAL_PROGRAMS : [])
    const seen = new Set()
    const list = []

    for (const raw of source) {
      if (raw === null || raw === undefined) continue
      if (typeof raw === 'string') {
        const trimmed = raw.trim()
        if (!trimmed || seen.has(trimmed.toLowerCase())) continue
        seen.add(trimmed.toLowerCase())
        list.push({
          value: trimmed,
          label: trimmed,
          sublabel: '',
          searchText: trimmed.toLowerCase(),
        })
        continue
      }

      const rawVal = raw.value !== undefined && raw.value !== null
        ? String(raw.value)
        : String(raw.name || raw.label || '')
      const val = rawVal.trim()
      const baseLabel = String(raw.label || raw.name || val).trim()
      const acronym = String(raw.acronym || '').trim()
      if (!baseLabel || (!val && val !== '') || seen.has(val.toLowerCase())) continue
      seen.add(val.toLowerCase())

      const displayLabel =
        acronym && !raw.label && !baseLabel.includes(`(${acronym})`)
          ? `${baseLabel} (${acronym})`
          : baseLabel
      const sublabel = String(raw.sublabel || raw.college || raw.college_name || '').trim()
      const extraKeywords = String(raw.keywords || '').trim()

      list.push({
        value: val,
        label: displayLabel,
        acronym,
        sublabel,
        searchText: `${displayLabel} ${acronym} ${sublabel} ${extraKeywords} ${val}`.toLowerCase(),
      })
    }
    return list
  }, [options, fallbackToPrograms])

  const allEntries = useMemo(() => {
    if (!emptyOptionLabel) return normalizedOptions
    const alreadyHasEmpty = normalizedOptions.some((opt) => opt.value === String(emptyOptionValue))
    if (alreadyHasEmpty) return normalizedOptions
    return [
      {
        value: String(emptyOptionValue),
        label: emptyOptionLabel,
        sublabel: '',
        searchText: emptyOptionLabel.toLowerCase(),
        isEmptyOption: true,
      },
      ...normalizedOptions,
    ]
  }, [normalizedOptions, emptyOptionLabel, emptyOptionValue])

  const selectedOption = useMemo(() => {
    const strVal = value === null || value === undefined ? '' : String(value)
    if (strVal === '' && emptyOptionLabel) {
      return { value: String(emptyOptionValue), label: emptyOptionLabel, sublabel: '', isEmptyOption: true }
    }
    if (!strVal) return null
    const lower = strVal.trim().toLowerCase()
    return (
      allEntries.find(
        (opt) =>
          opt.value.toLowerCase() === lower ||
          opt.label.toLowerCase() === lower ||
          (opt.acronym && opt.acronym.toLowerCase() === lower)
      ) || { value: strVal, label: strVal, sublabel: '' }
    )
  }, [allEntries, value, emptyOptionLabel, emptyOptionValue])

  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [highlightIndex, setHighlightIndex] = useState(0)
  const [menuStyle, setMenuStyle] = useState(null)

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return allEntries
    return allEntries.filter((opt) => opt.searchText.includes(q))
  }, [allEntries, query])

  const updateMenuPosition = useCallback(() => {
    const anchor = containerRef.current
    if (!anchor) return
    const rect = anchor.getBoundingClientRect()
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight
    const viewportWidth = window.innerWidth || document.documentElement.clientWidth
    const spaceBelow = viewportHeight - rect.bottom - 12
    const spaceAbove = rect.top - 12
    const openUpward = spaceBelow < 220 && spaceAbove > spaceBelow
    const maxHeight = Math.max(140, Math.min(280, openUpward ? spaceAbove - 8 : spaceBelow - 8))
    const width = Math.min(rect.width, viewportWidth - 24)
    const left = Math.max(12, Math.min(rect.left, viewportWidth - width - 12))

    setMenuStyle({
      position: 'fixed',
      left: `${left}px`,
      width: `${width}px`,
      maxHeight: `${maxHeight}px`,
      ...(openUpward
        ? { bottom: `${viewportHeight - rect.top + 6}px`, top: 'auto' }
        : { top: `${rect.bottom + 6}px`, bottom: 'auto' }),
      zIndex: 1400,
    })
  }, [])

  useEffect(() => {
    if (!open) return undefined
    updateMenuPosition()
    function handleOutsideClick(event) {
      const inContainer = containerRef.current?.contains(event.target)
      const inMenu = menuRef.current?.contains(event.target)
      if (!inContainer && !inMenu) {
        setOpen(false)
        setQuery('')
      }
    }
    function handleViewportChange() {
      updateMenuPosition()
    }
    document.addEventListener('pointerdown', handleOutsideClick)
    window.addEventListener('resize', handleViewportChange)
    window.visualViewport?.addEventListener('resize', handleViewportChange)
    window.addEventListener('scroll', handleViewportChange, true)
    return () => {
      document.removeEventListener('pointerdown', handleOutsideClick)
      window.removeEventListener('resize', handleViewportChange)
      window.visualViewport?.removeEventListener('resize', handleViewportChange)
      window.removeEventListener('scroll', handleViewportChange, true)
    }
  }, [open, updateMenuPosition])

  useEffect(() => {
    if (!open || !menuRef.current) return
    const activeItem = menuRef.current.querySelector(`[data-option-index="${highlightIndex}"]`)
    if (activeItem && typeof activeItem.scrollIntoView === 'function') {
      activeItem.scrollIntoView({ block: 'nearest' })
    }
  }, [open, highlightIndex])

  function selectOption(opt) {
    onChange?.(opt ? opt.value : String(emptyOptionValue))
    setOpen(false)
    setQuery('')
  }

  function handleKeyDown(event) {
    if (disabled) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (!open) {
        setOpen(true)
        setHighlightIndex(0)
      } else {
        setHighlightIndex((idx) => Math.min(Math.max(filteredOptions.length - 1, 0), idx + 1))
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setHighlightIndex((idx) => Math.max(0, idx - 1))
    } else if (event.key === 'Enter' && open) {
      event.preventDefault()
      if (filteredOptions[highlightIndex]) {
        selectOption(filteredOptions[highlightIndex])
      }
    } else if (event.key === 'Escape') {
      setOpen(false)
      setQuery('')
    } else if (event.key === 'Tab') {
      setOpen(false)
      setQuery('')
    }
  }

  const hasSelectedRealValue =
    value !== '' &&
    value !== null &&
    value !== undefined &&
    String(value) !== String(emptyOptionValue)
  const displayText = open
    ? query
    : selectedOption && !selectedOption.isEmptyOption
      ? selectedOption.label
      : (emptyOptionLabel && String(value) === String(emptyOptionValue) && emptyOptionValue !== '' ? emptyOptionLabel : '')

  const totalCount = normalizedOptions.length
  const matchCount = filteredOptions.filter((opt) => !opt.isEmptyOption).length

  const menuNode = open && !disabled && menuStyle ? (
    <div className="searchable-select-popover" ref={menuRef} style={menuStyle}>
      {totalCount > 0 && (
        <div className="searchable-select-status" aria-live="polite">
          <span>
            {query.trim()
              ? `${matchCount} of ${totalCount} matching`
              : `${totalCount} ${totalCount === 1 ? 'option' : 'options'} — type to filter`}
          </span>
        </div>
      )}
      <ul className="searchable-select-menu" id={listboxId} role="listbox">
        {filteredOptions.length === 0 ? (
          <li className="searchable-select-empty">{emptyMessage}</li>
        ) : (
          filteredOptions.map((opt, idx) => {
            const isSelected = selectedOption && selectedOption.value === opt.value
            const isHighlighted = idx === highlightIndex
            return (
              <li
                aria-selected={Boolean(isSelected)}
                className={`searchable-select-option${isSelected ? ' is-selected' : ''}${isHighlighted ? ' is-highlighted' : ''}${opt.isEmptyOption ? ' is-empty-option' : ''}`}
                data-option-index={idx}
                key={`${opt.value}-${idx}`}
                onMouseDown={(event) => {
                  event.preventDefault()
                  selectOption(opt)
                }}
                onMouseEnter={() => setHighlightIndex(idx)}
                role="option"
              >
                <div className="searchable-select-option-main">
                  <span className="searchable-select-option-label">{opt.label}</span>
                  {opt.sublabel && <small className="searchable-select-option-sub">{opt.sublabel}</small>}
                </div>
                {isSelected && (
                  <svg aria-hidden="true" className="searchable-select-check" height="14" viewBox="0 0 24 24" width="14">
                    <path d="M5 13l4 4L19 7" />
                  </svg>
                )}
              </li>
            )
          })
        )}
      </ul>
    </div>
  ) : null

  const showClearButton = Boolean(hasSelectedRealValue && allowClear && !disabled)

  return (
    <div className={`searchable-select ${open ? 'is-open' : ''} ${disabled ? 'is-disabled' : ''} ${showSearchIcon ? '' : 'is-no-search-icon'} ${showClearButton ? 'has-clear' : ''} ${className}`.trim()} ref={containerRef}>
      <div className="searchable-select-control">
        {showSearchIcon && (
          <svg aria-hidden="true" className="searchable-select-search-icon" height="15" viewBox="0 0 24 24" width="15">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
        )}
        <input
          aria-autocomplete="list"
          aria-controls={listboxId}
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-label={ariaLabel}
          autoComplete="off"
          className="searchable-select-input"
          data-1p-ignore="true"
          data-bwignore="true"
          data-form-type="other"
          data-lpignore="true"
          data-protonpass-ignore="true"
          disabled={disabled}
          id={inputId}
          name={name}
          onChange={(event) => {
            setQuery(event.target.value)
            setHighlightIndex(0)
            if (!open) setOpen(true)
            if (!event.target.value && hasSelectedRealValue && allowClear) {
              onChange?.(String(emptyOptionValue))
            }
          }}
          onClick={() => {
            if (!disabled && !open) {
              setOpen(true)
              setQuery('')
              setHighlightIndex(0)
            }
          }}
          onFocus={() => {
            if (!disabled) {
              setOpen(true)
              setQuery('')
              setHighlightIndex(0)
            }
          }}
          onKeyDown={handleKeyDown}
          placeholder={
            selectedOption && !selectedOption.isEmptyOption && open
              ? selectedOption.label
              : (emptyOptionLabel || placeholder)
          }
          ref={inputRef}
          required={required && !hasSelectedRealValue}
          role="combobox"
          spellCheck={false}
          type="search"
          value={displayText}
        />
        {hasSelectedRealValue && allowClear && !disabled && (
          <button
            aria-label={clearLabel}
            className="searchable-select-clear"
            onClick={(event) => {
              event.preventDefault()
              event.stopPropagation()
              selectOption(null)
              inputRef.current?.focus()
            }}
            tabIndex={-1}
            type="button"
          >
            ×
          </button>
        )}
        <svg aria-hidden="true" className="searchable-select-chevron" height="16" viewBox="0 0 24 24" width="16">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </div>

      {/* Semantic datalist mirror for progressive enhancement / DOM inspection */}
      <datalist id={datalistId}>
        {normalizedOptions.map((opt) => (
          <option key={opt.value} value={opt.label} />
        ))}
      </datalist>

      {menuNode && typeof document !== 'undefined' ? createPortal(menuNode, document.body) : menuNode}
    </div>
  )
}

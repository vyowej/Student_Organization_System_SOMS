import { useId, useMemo } from 'react'
import SearchableSelect from './SearchableSelect.jsx'

/**
 * Compact dropdown filter that automatically upgrades to a searchable
 * datalist combobox when the option count exceeds `searchThreshold`.
 */
export default function FilterSelect({
  label,
  value,
  onChange,
  options = [],
  className = '',
  searchable,
  searchThreshold = 8,
  placeholder,
}) {
  const id = useId()

  const normalized = useMemo(
    () =>
      (options || []).map((option) =>
        typeof option === 'string' ? { value: option, label: option } : option
      ),
    [options]
  )

  const useSearchable =
    searchable !== undefined ? Boolean(searchable) : normalized.length > searchThreshold

  if (useSearchable) {
    const firstVal = normalized[0]?.value ?? ''
    const hasAllDefault = firstVal === 'All' || firstVal === ''
    return (
      <div className={`filter-select filter-select--searchable ${className}`.trim()}>
        <label htmlFor={id}>{label}</label>
        <SearchableSelect
          allowClear={hasAllDefault}
          ariaLabel={label}
          className="filter-select-searchable"
          emptyOptionLabel={hasAllDefault ? normalized[0].label : ''}
          emptyOptionValue={hasAllDefault ? firstVal : ''}
          id={id}
          onChange={onChange}
          options={normalized}
          placeholder={placeholder || `Search ${String(label || 'options').toLowerCase()}…`}
          showSearchIcon={false}
          value={value}
        />
      </div>
    )
  }

  return (
    <div className={`filter-select ${className}`.trim()}>
      <label htmlFor={id}>{label}</label>
      <div className="filter-select-control">
        <select id={id} onChange={(event) => onChange(event.target.value)} value={value}>
          {normalized.map((item) => (
            <option key={item.value} value={item.value}>{item.label}</option>
          ))}
        </select>
        <svg aria-hidden="true" className="filter-select-caret" height="16" viewBox="0 0 24 24" width="16"><path d="m6 9 6 6 6-6" /></svg>
      </div>
    </div>
  )
}

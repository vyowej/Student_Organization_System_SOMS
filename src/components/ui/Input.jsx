import { useId } from 'react'

export default function Input({
  label,
  id,
  className = '',
  fieldClassName = '',
  error = '',
  helperText = '',
  required = false,
  ...props
}) {
  const autoId = useId()
  const inputId = id || autoId
  const feedbackId = error ? `${inputId}-error` : helperText ? `${inputId}-helper` : undefined

  return (
    <div className={`form-field ${fieldClassName}`.trim()}>
      {label && (
        <label htmlFor={inputId}>
          {label}
          {required && <span aria-hidden="true" style={{ color: 'var(--danger)', marginLeft: '3px' }}>*</span>}
        </label>
      )}
      <input
        aria-describedby={feedbackId}
        aria-invalid={error ? 'true' : undefined}
        className={`input ${className}`.trim()}
        id={inputId}
        required={required}
        {...props}
      />
      {error ? (
        <p className="form-field-error" id={feedbackId} role="alert">
          {error}
        </p>
      ) : helperText ? (
        <p className="form-field-helper" id={feedbackId}>
          {helperText}
        </p>
      ) : null}
    </div>
  )
}

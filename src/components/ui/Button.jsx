export default function Button({
  children,
  variant = 'primary',
  className = '',
  type = 'button',
  loading = false,
  disabled = false,
  ...props
}) {
  return (
    <button
      aria-busy={loading || undefined}
      className={`button button-${variant} ${className}`.trim()}
      disabled={disabled || loading}
      type={type}
      {...props}
    >
      {loading && <span aria-hidden="true" className="button-spinner" />}
      {children}
    </button>
  )
}

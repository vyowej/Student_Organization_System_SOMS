export default function Button({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  loading = false,
  disabled = false,
  ...props
}) {
  const sizeClass = size === 'sm' ? 'button-sm' : size === 'lg' ? 'button-lg' : ''
  return (
    <button
      aria-busy={loading || undefined}
      className={`button button-${variant} ${sizeClass} ${className}`.trim()}
      disabled={disabled || loading}
      type={type}
      {...props}
    >
      {loading && <span aria-hidden="true" className="button-spinner" />}
      {children}
    </button>
  )
}

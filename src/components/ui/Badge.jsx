export default function Badge({ children, tone = 'neutral', className = '', ...props }) {
  const toneClass = tone === 'neutral' ? '' : ` badge-${tone}`

  return (
    <span className={`badge${toneClass} ${className}`.trim()} {...props}>
      {children}
    </span>
  )
}

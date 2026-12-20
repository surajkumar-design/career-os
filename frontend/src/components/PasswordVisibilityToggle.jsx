import './passwordVisibility.css'

export default function PasswordVisibilityToggle({ visible, onToggle, label }) {
  const action = visible ? 'Hide' : 'Show'

  return (
    <button
      className="password-visibility-toggle"
      type="button"
      onClick={onToggle}
      aria-label={`${action} ${label}`}
      aria-pressed={visible}
      title={`${action} ${label}`}
    >
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" />
        <circle cx="12" cy="12" r="3" />
        {visible && <path d="M3 3 21 21" />}
      </svg>
    </button>
  )
}

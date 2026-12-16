import { Link } from 'react-router-dom'

export default function Brand({ onClick }) {
  return (
    <Link className="brand" to="/applications" aria-label="Career OS home" onClick={onClick}>
      <span className="brand-mark" aria-hidden="true">C</span>
      <span>career<span className="brand-light">os</span></span>
    </Link>
  )
}

const returnPathKey = 'career-os-oauth-return-path'

export function applicationReturnPath(location) {
  const pathname = location?.pathname || ''
  if (!/^\/(?:applications(?:\/|$)|(?:dashboard|schedule|resumes|analyzer|interviews|reminders|notifications|settings)$)/.test(pathname) || pathname.includes('//') || pathname.includes('\\')) {
    return '/dashboard'
  }
  return `${pathname}${location.search || ''}${location.hash || ''}`
}

export function saveOAuthReturnPath(location) {
  window.sessionStorage.setItem(returnPathKey, applicationReturnPath(location))
}

export function takeOAuthReturnPath() {
  const path = window.sessionStorage.getItem(returnPathKey)
  window.sessionStorage.removeItem(returnPathKey)
  return applicationReturnPath(path ? new URL(path, window.location.origin) : null)
}

export function clearOAuthReturnPath() {
  window.sessionStorage.removeItem(returnPathKey)
}

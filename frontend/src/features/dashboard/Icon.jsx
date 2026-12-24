const paths = {
  dashboard: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  applications: 'M3 7h18v13H3z M9 7V4h6v3 M3 11l9 3 9-3 M12 13v3',
  resumes: 'M6 3h8l5 5v13H6z M14 3v6h5 M9 13h7 M9 17h5',
  analyzer: 'M18 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M16 15l5 6 M8 10l2 2 4-4',
  preparation: 'M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15',
  interviews: 'M4 4h16v13H9l-5 4z M8 9h8 M8 13h5',
  schedule: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 6v6l4 3',
  reminders: 'M3 5h18v16H3z M7 3v4 M17 3v4 M3 10h18 M8 15l3 3 5-5',
  notifications: 'M4 17h16l-2-4V9a6 6 0 0 0-12 0v4z M10 20q2 3 4 0',
  support: 'M3 13v-2a9 9 0 0 1 18 0v6q0 4-8 4 M3 12h4v6H3z M21 12h-4v6h4',
  settings: 'M3 6h4m4 0h10 M3 17h10m4 0h4 M7 4h4v4H7z M13 15h4v4h-4z',
  logout: 'M10 4H4v16h6 M9 12h12m-5-5 5 5-5 5',
  menu: 'M3 6h18M3 12h18M3 18h18',
  moon: 'M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12z',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M12 2v2m0 16v2M2 12h2m16 0h2 M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  offer: 'M7 3h10v6a5 5 0 0 1-10 0z M7 5H3q0 7 5 7m9-7h4q0 7-5 7M12 14v6m-5 1h10',
  rejected: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M8 8l8 8m0-8-8 8',
  plus: 'M12 4v16M4 12h16',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
}
export default function Icon({ name }) {
  return <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>
}

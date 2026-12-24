import PrepDashboard from './PrepDashboard'
import { useNotificationReads } from './useNotificationReads'
import { notificationItems } from './notificationKeys'
import { HeaderMenus, NotificationsPage } from './NotificationBell'
import Schedule from '../schedule/Schedule'
import { isDue } from '../schedule/calendar'
import { useSchedule } from '../schedule/useSchedule'
import SettingsPage from '../settings/SettingsPage'
import { usePreferences } from '../settings/preferences'
import { useAllowance } from '../settings/useAllowance'
import { useEffect, useRef, useState } from 'react'
import { NavLink } from 'react-router-dom'
import Brand from '../../components/Brand'
import { useApplications } from '../applications/useApplications'
import { useAuth } from '../auth/useAuth'
import ApplicationForm from '../applications/ApplicationForm'
import { localToday } from './storage'
import { useCloudList } from './useCloudList'
import { ReminderList, RoleTools } from './WorkspaceTools'
import Overview from './Overview'
import Icon from './Icon'
import '../applications/applications.css'
import './workspace.css'

const menu = {
  dashboard: 'Dashboard', applications: 'Applications', resumes: 'Resume manager',
  analyzer: 'Resume analyzer', schedule: 'Scheduled interviews', preparation: 'Interview preparation', interviews: 'Mock interviews', reminders: 'Reminders',
  notifications: 'Notifications', support: 'Support', settings: 'Settings',
}

function WorkspaceNav({ due, auth, close }) {
  return <>
    <Brand onClick={close} />
    <nav aria-label="Workspace">
      {Object.entries(menu).map(([key, label]) =>
        <NavLink key={key} to={'/' + key} onClick={close} title={label} aria-label={label}>
          <Icon name={key} /><span>{label}</span>
          {key === 'notifications' && due > 0 && <b>{due}</b>}
        </NavLink>)}
    </nav>
    <button className="ws-signout" title="Sign out" aria-label="Sign out" onClick={auth.signOut}><Icon name="logout" /><span>Sign out</span></button>
  </>
}

export default function Workspace({ user, section, children }) {
  const auth = useAuth()
  const schedule = useSchedule(user.id)
  const scheduledAlerts = schedule.events.filter(row => isDue(row, schedule.now))
  const { applications, loading, error, saving, save, clearMessages } = useApplications(user.id)
  const [form, setForm] = useState(undefined)
  const drawer = useRef(null)
  const followUps = useCloudList('follow_up_reminders', 'career-reminders-' + user.id, 'date')
  const { settings, saveSettings, saving: savingSettings, failed } = usePreferences()
  const allowance = useAllowance()
  const { usage } = allowance
  const [preferenceError, setPreferenceError] = useState('')
  const [systemDark, setSystemDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches)
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const change = event => setSystemDark(event.matches)
    media.addEventListener('change', change)
    return () => media.removeEventListener('change', change)
  }, [])
  const dark = settings.theme === 'dark' || (settings.theme === 'system' && systemDark)
  const collapsed = settings.collapsed
  const [today, setToday] = useState(localToday)
  useEffect(() => {
    const timer = setInterval(() => setToday(localToday()), 30000)
    return () => clearInterval(timer)
  }, [])
  const first = String(settings.display_name || user.email?.split('@')[0] || '').trim().split(/[\s._]+/)[0]
  const name = first ? first[0].toUpperCase() + first.slice(1) : 'there'
  const reminders = [...followUps.items].sort((a, b) => Number(a.done) - Number(b.done) || a.date.localeCompare(b.date))
  const usageAlert = Boolean(settings.usage_alerts && usage &&
    (usage.starts >= 0.8 * usage.start_limit || usage.requests >= 0.8 * usage.request_limit))
  const alerts = notificationItems(scheduledAlerts, reminders, today, schedule.now, settings.reminder_alerts, usageAlert && usage.reset_at)
  const keys = alerts.map(item => item.key)
  const { unread, mark, error: readError } = useNotificationReads(user.id, keys)
  const inbox = { items: alerts, jobs: applications, unread, mark, error: readError }
  const due = unread.length
  const changeAppearance = changes => {
    setPreferenceError('')
    saveSettings(changes).catch(error => setPreferenceError(error.message))
  }
  const toggleTheme = () => changeAppearance({ theme: dark ? 'light' : 'dark' })
  const toggleSidebar = () => changeAppearance({ collapsed: !collapsed })
  const edit = row => { clearMessages(); setForm(row) }
  const add = () => edit(null)
  const themeLabel = dark ? 'Switch to light mode' : 'Switch to dark mode'
  const nav = { auth, due }
  return <div className={'workspace' + (dark ? ' ws-dark' : '') + (collapsed ? ' ws-compact' : '')}>
    <aside className="ws-rail"><WorkspaceNav {...nav} /></aside>
    <dialog className="ws-drawer" ref={drawer} aria-label="Navigation"
      onClick={event => { if (event.target === drawer.current) drawer.current.close() }}>
      <div><button aria-label="Close menu" onClick={() => drawer.current.close()}>Close</button>
        <WorkspaceNav {...nav} close={() => drawer.current.close()} /></div>
    </dialog>
    <div className="ws-stage">
      <header className="ws-top">
        <button className="ws-desktop" disabled={savingSettings || failed} onClick={toggleSidebar} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}><Icon name="menu" /></button>
        <button className="ws-mobile" onClick={() => drawer.current.showModal()} aria-label="Open menu"><Icon name="menu" /></button>
        <strong>{menu[section]}</strong>
        <button aria-label={themeLabel} title={themeLabel} disabled={savingSettings || failed} onClick={toggleTheme}><Icon name={dark ? 'sun' : 'moon'} /></button>
        <HeaderMenus inbox={inbox} initial={name[0]?.toUpperCase()} email={user.email} signOut={auth.signOut} />
      </header>
      {preferenceError && <p role="alert">{preferenceError}</p>}
      {section === 'applications' ? children : <main className="ws-main">
        {section !== 'dashboard' && <h1>{menu[section]}</h1>}
        {(auth.error || (error && form === undefined)) && <p role="alert">{auth.error || error}</p>}
        {followUps.error && <p role="alert">{followUps.error}</p>}
        {section === 'settings' ? <SettingsPage user={user} auth={auth} allowance={allowance} schedule={schedule} /> :
          section === 'schedule' ? <Schedule schedule={schedule} jobs={applications} add={add} /> :
          section === 'notifications' ? <NotificationsPage {...inbox} followUps={followUps} enabled={settings.reminder_alerts} /> :
          section === 'reminders' ? <ReminderList items={reminders} today={today} list={followUps} /> :
          loading ? <div className="ws-skeleton" role="status" aria-label="Loading applications" /> :
          section === 'preparation' ? <PrepDashboard jobs={applications} schedule={schedule} userId={user.id} add={add} edit={edit} /> :
          section === 'dashboard' ?
            <Overview schedule={schedule} rows={applications} name={name} add={add} edit={edit} reminders={reminders} today={today} /> :
            <RoleTools key={section} section={section} rows={applications} add={add} userId={user.id} />}
      </main>}
      {form !== undefined && <ApplicationForm application={form} saving={saving} error={error} onSave={save} onClose={() => setForm(undefined)} />}
    </div>
  </div>
}

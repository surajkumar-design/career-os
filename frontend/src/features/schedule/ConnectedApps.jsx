import { Link } from 'react-router-dom'
import { dateLabel } from '../../lib/dateLabel'

export default function ConnectedApps({ schedule }) {
  const { link, busy, connect, disconnect, notice, error, refresh } = schedule
  return <div className="calendar-card">
    <strong>Google Calendar</strong>
    <p>Read-only access. Career OS checks your primary calendar for interviews in the next 90 days. It never changes Google events or contacts attendees.</p>
    <p>Only confirmed interviews are saved. Their times, location, meeting link and cancellations sync while connected.</p>
    {link?.connected && <p>{link.reconnect ? 'Permission expired. Reconnect to resume sync.' : 'Connected'}
      {link.synced_at && ' - Last sync ' + dateLabel(link.synced_at)}</p>}
    {link && !link.configured && <p role="status">Calendar setup is pending on the server. You can still schedule interviews manually.</p>}
    <div className="schedule-actions">
      {link?.configured && (!link.connected || link.reconnect) &&
        <button className="ws-primary" disabled={busy} onClick={connect}>{link.connected ? 'Reconnect' : 'Connect Google Calendar'}</button>}
      {link?.connected && <button className="secondary-button" disabled={busy} onClick={() => {
        if (window.confirm('Stop syncing Google Calendar? Imported interviews will remain in Career OS.')) disconnect()
      }}>Disconnect</button>}
      {error && <button className="ws-link" disabled={busy} onClick={refresh}>Retry</button>}
      <Link to="/schedule">Scheduled interviews</Link>
    </div>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
  </div>
}

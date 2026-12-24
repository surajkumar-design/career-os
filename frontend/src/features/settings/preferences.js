import { createContext, useContext } from 'react'
import { readLocal } from '../dashboard/storage'

export const Preferences = createContext(null)
export const usePreferences = () => useContext(Preferences)

export function defaults(user) {
  return {
    display_name: user.user_metadata?.full_name || user.user_metadata?.name || '',
    theme: readLocal('career-dark', false) ? 'dark' : 'light',
    collapsed: readLocal('career-collapsed', false),
    page_size: 10, reminder_alerts: true, support_email: true, usage_alerts: true,
    interview_focus: 'behavioral',
  }
}

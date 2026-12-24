import { adminPageData, tableParams } from './adminPageData'
import { createAsyncThunk, createSlice } from '@reduxjs/toolkit'
import { adminService } from './adminService'

export const loadAdminSection = createAsyncThunk('admin/loadSection', async ({ section, page = 1, daily = false, query = {} }) => {
  if (['users', 'support', 'usage', 'audit'].includes(section)) {
    const params = tableParams(query, page, daily)
    if (section === 'users') params.set('date_field', 'last_sign_in_at')
    const payload = await adminService[section](params)
    const result = section === 'users' ? { ...payload, rows: payload.users } : adminPageData(payload, page)
    return { ...result, query }
  }
  if (section === 'features') return adminService.features()
  if (section === 'settings') return adminService.settings()
  return adminService.overview()
})

export const verifyAdmin = createAsyncThunk('admin/verify', () => adminService.check())

const adminSlice = createSlice({
  name: 'admin',
  initialState: { isAdmin: false, verifying: true, section: 'overview', data: {}, loading: false, error: '', notice: '' },
  reducers: {
    selectAdminSection(state, action) { state.section = action.payload; state.error = ''; state.notice = '' },
    adminNotice(state, action) { state.notice = action.payload; state.error = '' },
    adminError(state, action) { state.error = action.payload; state.notice = '' },
    clearAdminMessages(state) { state.notice = ''; state.error = '' },
  },
  extraReducers(builder) {
    builder
      .addCase(verifyAdmin.pending, (state) => { state.verifying = true })
      .addCase(verifyAdmin.fulfilled, (state) => { state.verifying = false; state.isAdmin = true })
      .addCase(verifyAdmin.rejected, (state) => { state.verifying = false; state.isAdmin = false })
      .addCase(loadAdminSection.pending, (state, action) => { state.requestId = action.meta.requestId; state.loading = true; state.error = '' })
      .addCase(loadAdminSection.fulfilled, (state, action) => { if (state.requestId !== action.meta.requestId) return; state.loading = false; state.data[action.meta.arg.section] = action.payload })
      .addCase(loadAdminSection.rejected, (state, action) => { if (state.requestId !== action.meta.requestId) return; state.loading = false; state.error = action.error.message || 'Could not load admin data.' })
  },
})

export const { selectAdminSection, adminNotice, adminError, clearAdminMessages } = adminSlice.actions
export default adminSlice.reducer

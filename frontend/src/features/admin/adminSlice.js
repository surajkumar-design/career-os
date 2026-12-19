import { createAsyncThunk, createSlice } from '@reduxjs/toolkit'
import { adminService } from './adminService'

export const loadAdminSection = createAsyncThunk('admin/loadSection', async ({ section, search = '', page = 1 }) => {
  if (section === 'users') return adminService.users(search, page)
  if (section === 'support') return adminService.support()
  if (section === 'features') return adminService.features()
  if (section === 'settings') return adminService.settings()
  if (section === 'usage') return adminService.usage()
  if (section === 'audit') return adminService.audit()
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
      .addCase(loadAdminSection.pending, (state) => { state.loading = true; state.error = '' })
      .addCase(loadAdminSection.fulfilled, (state, action) => { state.loading = false; state.data[action.meta.arg.section] = action.payload })
      .addCase(loadAdminSection.rejected, (state, action) => { state.loading = false; state.error = action.error.message || 'Could not load admin data.' })
  },
})

export const { selectAdminSection, adminNotice, adminError, clearAdminMessages } = adminSlice.actions
export default adminSlice.reducer

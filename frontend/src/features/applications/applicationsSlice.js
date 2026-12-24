import { createAsyncThunk, createSlice } from '@reduxjs/toolkit'
import { deleteApplication, listApplications, saveApplication } from './applicationService'
import { sessionChanged } from '../auth/authSlice'

export const loadApplications = createAsyncThunk(
  'applications/load',
  async (userId) => listApplications(userId),
  {
    condition: (userId, { getState }) => {
      const current = getState().applications
      return userId && !(current.userId === userId && ['loading', 'succeeded'].includes(current.loadStatus))
    },
  },
)

export const persistApplication = createAsyncThunk(
  'applications/save',
  async ({ form, id }) => saveApplication(form, id),
)

export const removeApplication = createAsyncThunk(
  'applications/remove',
  async (id) => {
    await deleteApplication(id)
    return id
  },
)

const applicationsSlice = createSlice({
  name: 'applications',
  initialState: {
    items: [],
    userId: null,
    loadStatus: 'idle',
    error: '',
    notice: '',
    saving: false,
  },
  reducers: {
    interviewScheduled(state, action) {
      const row = state.items.find(item => item.id === action.payload)
      if (row && ['saved', 'applied'].includes(row.status)) row.status = 'interviewing'
    },
    clearApplicationMessages(state) {
      state.error = ''
      state.notice = ''
    },
    resetApplications(state) {
      state.items = []
      state.loadStatus = 'idle'
      state.error = ''
      state.notice = ''
    },
  },
  extraReducers(builder) {
    builder
      .addCase(loadApplications.pending, (state, action) => {
        if (state.userId !== action.meta.arg) {
          state.items = []
          state.userId = action.meta.arg
        }
        state.loadStatus = 'loading'
        state.error = ''
      })
      .addCase(loadApplications.fulfilled, (state, action) => {
        if (state.userId !== action.meta.arg) return
        state.items = action.payload ?? []
        state.loadStatus = 'succeeded'
      })
      .addCase(loadApplications.rejected, (state, action) => {
        if (state.userId !== action.meta.arg) return
        state.loadStatus = 'failed'
        state.error = action.error.message || 'Could not load applications.'
      })
      .addCase(persistApplication.pending, (state) => {
        state.saving = true
        state.error = ''
        state.notice = ''
      })
      .addCase(persistApplication.fulfilled, (state, action) => {
        state.saving = false
        const updated = action.payload
        const index = state.items.findIndex((item) => item.id === updated.id)
        if (index === -1) state.items.unshift(updated)
        else state.items[index] = updated
        state.notice = 'Application saved.'
      })
      .addCase(persistApplication.rejected, (state, action) => {
        state.saving = false
        state.error = action.error.message || 'Could not save this application.'
      })
      .addCase(removeApplication.pending, (state) => {
        state.error = ''
        state.notice = ''
      })
      .addCase(removeApplication.fulfilled, (state, action) => {
        state.items = state.items.filter((item) => item.id !== action.payload)
        state.notice = 'Application deleted.'
      })
      .addCase(removeApplication.rejected, (state, action) => {
        state.error = action.error.message || 'Could not delete this application.'
      })
      .addCase(sessionChanged, (state, action) => {
        const nextUserId = action.payload?.id ?? null
        if (state.userId !== nextUserId) {
          state.items = []
          state.userId = nextUserId
          state.loadStatus = 'idle'
          state.error = ''
          state.notice = ''
        }
      })
  },
})

export const { interviewScheduled, clearApplicationMessages, resetApplications } = applicationsSlice.actions
export default applicationsSlice.reducer

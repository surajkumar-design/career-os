import { createAsyncThunk, createSlice } from '@reduxjs/toolkit'
import { clearOAuthReturnPath, saveOAuthReturnPath } from './oauth'

export const initializeAuth = createAsyncThunk(
  'auth/initialize',
  async () => {
    const { supabase } = await import('../../supabaseClient')
    if (!supabase) return null
    const { data, error } = await supabase.auth.getSession()
    if (error) throw error
    return data.session?.user ?? null
  },
  { condition: (_, { getState }) => getState().auth.status !== 'loading' },
)

export const authenticate = createAsyncThunk('auth/authenticate', async ({ mode, email, password }) => {
  const { supabase } = await import('../../supabaseClient')
  if (!supabase) throw new Error('Supabase is not configured.')
  if (mode === 'signup') {
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { emailRedirectTo: window.location.origin },
    })
    if (error) throw error
    return {
      user: data.session?.user ?? null,
      notice: data.session
        ? 'Your account is ready. Welcome to Career OS.'
        : 'Check ' + email.trim() + ' for a confirmation link to finish creating your account.',
    }
  }
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
  if (error) {
    if (error.code === 'user_banned') {
      throw new Error('This account cannot sign in right now. Contact support to request a review.')
    }
    if (error.code === 'invalid_credentials') {
      throw new Error("Invalid login credentials. If you haven't registered yet, choose Create account.")
    }
    throw error
  }
  const { data: adminMembership, error: roleError } = await supabase
    .from('admin_users')
    .select('user_id')
    .eq('user_id', data.user.id)
    .maybeSingle()
  if (roleError) {
    await supabase.auth.signOut({ scope: 'local' })
    throw new Error('Could not verify this account for user access. Please try again.')
  }
  if (adminMembership) {
    await supabase.auth.signOut({ scope: 'local' })
    throw new Error('No user found')
  }
  return { user: data.user, notice: 'You’re signed in. Welcome back.' }
})

export const signInWithGoogle = createAsyncThunk('auth/signInWithGoogle', async (from) => {
  const { supabase } = await import('../../supabaseClient')
  if (!supabase) throw new Error('Supabase is not configured.')
  saveOAuthReturnPath(from)
  try {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    })
    if (error) throw error
  } catch (error) {
    clearOAuthReturnPath()
    throw error
  }
})

export const requestPasswordReset = createAsyncThunk('auth/requestPasswordReset', async (email) => {
  const { supabase } = await import('../../supabaseClient')
  if (!supabase) throw new Error('Supabase is not configured.')
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: `${window.location.origin}/reset-password`,
  })
  if (error) throw error
  return true
})

export const updatePassword = createAsyncThunk('auth/updatePassword', async (password, { dispatch }) => {
  const { supabase } = await import('../../supabaseClient')
  if (!supabase) throw new Error('Supabase is not configured.')
  const { error: updateError } = await supabase.auth.updateUser({ password })
  if (updateError) throw updateError

  const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' })
  if (signOutError) throw signOutError
  dispatch(sessionChanged(null))
  return true
})

export const signOut = createAsyncThunk('auth/signOut', async (_, { dispatch }) => {
  const { supabase } = await import('../../supabaseClient')
  if (!supabase) return
  const { error } = await supabase.auth.signOut()
  if (error) throw error
  dispatch(sessionChanged(null))
})

const authSlice = createSlice({
  name: 'auth',
  initialState: { user: null, status: 'idle', busy: false, error: '', notice: '', recoveryStatus: 'idle' },
  reducers: {
    sessionChanged(state, action) {
      state.user = action.payload
      state.status = 'ready'
    },
    clearAuthMessages(state) {
      state.error = ''
      state.notice = ''
    },
    passwordRecoveryStarted(state) {
      state.recoveryStatus = 'active'
    },
    passwordRecoveryCleared(state) {
      state.recoveryStatus = 'idle'
    },
  },
  extraReducers(builder) {
    builder
      .addCase(initializeAuth.pending, (state) => {
        state.status = 'loading'
      })
      .addCase(initializeAuth.fulfilled, (state, action) => {
        state.user = action.payload
        state.status = 'ready'
      })
      .addCase(initializeAuth.rejected, (state, action) => {
        state.user = null
        state.status = 'ready'
        state.error = action.error.message || 'Could not check your session.'
      })
      .addCase(authenticate.pending, (state) => {
        state.busy = true
        state.error = ''
        state.notice = ''
      })
      .addCase(authenticate.fulfilled, (state, action) => {
        state.busy = false
        state.user = action.payload.user
        state.notice = action.payload.notice
      })
      .addCase(authenticate.rejected, (state, action) => {
        state.busy = false
        state.error = action.error.message || 'Something went wrong. Please try again.'
      })
      .addCase(signInWithGoogle.pending, (state) => {
        state.busy = true
        state.error = ''
        state.notice = ''
      })
      .addCase(signInWithGoogle.fulfilled, (state) => {
        state.busy = false
      })
      .addCase(signInWithGoogle.rejected, (state, action) => {
        state.busy = false
        state.error = action.error.message || 'Could not start Google sign-in. Please try again.'
      })
      .addCase(requestPasswordReset.pending, (state) => {
        state.busy = true
        state.error = ''
        state.notice = ''
      })
      .addCase(requestPasswordReset.fulfilled, (state) => {
        state.busy = false
        state.notice = 'If an account exists for that email, a password reset link is on its way. The link expires in one hour.'
      })
      .addCase(requestPasswordReset.rejected, (state, action) => {
        state.busy = false
        state.error = action.error.message || 'Could not send the reset email. Please try again.'
      })
      .addCase(updatePassword.pending, (state) => {
        state.busy = true
        state.error = ''
        state.notice = ''
      })
      .addCase(updatePassword.fulfilled, (state) => {
        state.busy = false
        state.user = null
        state.recoveryStatus = 'idle'
        state.notice = 'Your password has been updated. Sign in with your new password.'
      })
      .addCase(updatePassword.rejected, (state, action) => {
        state.busy = false
        state.error = action.error.message || 'Could not update your password. Please try again.'
      })
      .addCase(signOut.pending, (state) => {
        state.busy = true
        state.error = ''
      })
      .addCase(signOut.fulfilled, (state) => {
        state.busy = false
        state.user = null
        state.notice = 'You’ve been signed out.'
      })
      .addCase(signOut.rejected, (state, action) => {
        state.busy = false
        state.error = action.error.message || 'Could not sign out. Please try again.'
      })
  },
})

export const { sessionChanged, clearAuthMessages, passwordRecoveryStarted, passwordRecoveryCleared } = authSlice.actions
export default authSlice.reducer

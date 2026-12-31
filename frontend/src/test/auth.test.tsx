import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { LoginPage } from '../features/auth/pages/LoginPage'
import { ProtectedRoute } from '../features/auth/components/ProtectedRoute'
import { AuthProvider } from '../features/auth/context/auth-context'
import { authApi } from '../features/auth/api/auth-api'
import { AppError } from '../lib/errors'

// Helper to generate a mock JWT token with subject
function createMockJwt(userId: string, expInSeconds = 900): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const payload = btoa(
    JSON.stringify({
      sub: userId,
      exp: Math.floor(Date.now() / 1000) + expInSeconds,
      iat: Math.floor(Date.now() / 1000),
    })
  )
  return `${header}.${payload}.signature`
}

describe('Authentication Flow Tests', () => {
  beforeEach(() => {
    sessionStorage.clear()
    vi.restoreAllMocks()
  })

  it('1. validates required email and password fields on login submission', async () => {
    const user = userEvent.setup()

    render(
      <MemoryRouter>
        <AuthProvider>
          <LoginPage />
        </AuthProvider>
      </MemoryRouter>
    )

    const submitButton = screen.getByRole('button', { name: /Authenticate with API Gateway/i })
    await user.click(submitButton)

    expect(await screen.findByText(/Email is required/i)).toBeInTheDocument()
    expect(await screen.findByText(/Password is required/i)).toBeInTheDocument()
  })

  it('2. validates email format when an invalid email is provided', async () => {
    const user = userEvent.setup()

    render(
      <MemoryRouter>
        <AuthProvider>
          <LoginPage />
        </AuthProvider>
      </MemoryRouter>
    )

    const emailInput = screen.getByLabelText(/Business Email/i)
    const passwordInput = screen.getByLabelText(/Password/i)
    const submitButton = screen.getByRole('button', { name: /Authenticate with API Gateway/i })

    await user.type(emailInput, 'invalid-email-format')
    await user.type(passwordInput, 'validPassword123')
    await user.click(submitButton)

    expect(await screen.findByText(/Please enter a valid email address/i)).toBeInTheDocument()
  })

  it('3. executes successful login flow and redirects to dashboard', async () => {
    const user = userEvent.setup()
    const mockUserId = '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d'
    const mockToken = createMockJwt(mockUserId)

    vi.spyOn(authApi, 'login').mockResolvedValueOnce({
      accessToken: mockToken,
      refreshToken: 'mock-refresh-token-uuid',
      tokenType: 'Bearer',
      expiresIn: 900,
    })

    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<div data-testid="dashboard-target">Dashboard View</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    )

    await user.type(screen.getByLabelText(/Business Email/i), 'operator@finflow.io')
    await user.type(screen.getByLabelText(/Password/i), 'ValidPassword123')
    await user.click(screen.getByRole('button', { name: /Authenticate with API Gateway/i }))

    await waitFor(() => {
      expect(screen.getByTestId('dashboard-target')).toBeInTheDocument()
    })

    expect(sessionStorage.getItem('finflow_access_token')).toBe(mockToken)
    expect(sessionStorage.getItem('finflow_user_id')).toBe(mockUserId)
  })

  it('4. displays clear error message when invalid credentials return 401', async () => {
    const user = userEvent.setup()

    vi.spyOn(authApi, 'login').mockRejectedValueOnce(
      new AppError({
        message: 'Invalid email or password',
        status: 401,
        errorType: 'Unauthorized',
      })
    )

    render(
      <MemoryRouter>
        <AuthProvider>
          <LoginPage />
        </AuthProvider>
      </MemoryRouter>
    )

    await user.type(screen.getByLabelText(/Business Email/i), 'wrong@finflow.io')
    await user.type(screen.getByLabelText(/Password/i), 'WrongPass123')
    await user.click(screen.getByRole('button', { name: /Authenticate with API Gateway/i }))

    expect(await screen.findByText(/Invalid email or password/i)).toBeInTheDocument()
  })

  it('5. protects authenticated routes and redirects unauthenticated users to /login', () => {
    render(
      <MemoryRouter initialEntries={['/payments']}>
        <AuthProvider>
          <Routes>
            <Route
              path="/payments"
              element={
                <ProtectedRoute>
                  <div>Secret Payments Page</div>
                </ProtectedRoute>
              }
            />
            <Route path="/login" element={<div data-testid="login-redirect">Login View</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    )

    expect(screen.getByTestId('login-redirect')).toBeInTheDocument()
    expect(screen.queryByText('Secret Payments Page')).not.toBeInTheDocument()
  })
})

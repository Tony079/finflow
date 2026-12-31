import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { CreatePaymentPage } from '../features/payments/pages/CreatePaymentPage'
import { PaymentsListPage } from '../features/payments/pages/PaymentsListPage'
import { AuthProvider } from '../features/auth/context/auth-context'
import { paymentsApi } from '../features/payments/api/payments-api'
import { saveTrackedPayment } from '../features/payments/storage/payment-store'
import type { PaymentResponse } from '../types/api'

// Helper to set an authenticated user session in storage
function setMockAuthSession(userId = '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d') {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const payload = btoa(
    JSON.stringify({
      sub: userId,
      exp: Math.floor(Date.now() / 1000) + 900,
      iat: Math.floor(Date.now() / 1000),
    })
  )
  const token = `${header}.${payload}.signature`
  sessionStorage.setItem('finflow_access_token', token)
  sessionStorage.setItem('finflow_user_id', userId)
}

describe('Payments Feature Tests', () => {
  beforeEach(() => {
    sessionStorage.clear()
    vi.restoreAllMocks()
  })

  it('1. validates amount and currency fields on payment submission', async () => {
    setMockAuthSession()
    const user = userEvent.setup()

    render(
      <MemoryRouter>
        <AuthProvider>
          <CreatePaymentPage />
        </AuthProvider>
      </MemoryRouter>
    )

    const amountInput = screen.getByLabelText(/Payment Amount/i)
    await user.clear(amountInput)
    await user.type(amountInput, '-10')

    const submitBtn = screen.getByRole('button', { name: /Submit Payment/i })
    await user.click(submitBtn)

    expect(await screen.findByText(/Amount must be greater than zero/i)).toBeInTheDocument()
  })

  it('2. constructs payment creation request with Idempotency-Key and User-Id', async () => {
    const mockUserId = '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d'
    setMockAuthSession(mockUserId)
    const user = userEvent.setup()

    const mockCreatedPayment: PaymentResponse = {
      paymentId: 'c83f3e1a-1111-2222-3333-444455556666',
      userId: mockUserId,
      amount: 250.0,
      currency: 'USD',
      status: 'PENDING',
      description: 'Invoice #1042',
      createdAt: new Date().toISOString(),
      updatedAt: null,
    }

    const createPaymentSpy = vi.spyOn(paymentsApi, 'createPayment').mockResolvedValueOnce(mockCreatedPayment)

    render(
      <MemoryRouter>
        <AuthProvider>
          <CreatePaymentPage />
        </AuthProvider>
      </MemoryRouter>
    )

    const amountInput = screen.getByLabelText(/Payment Amount/i)
    await user.clear(amountInput)
    await user.type(amountInput, '250')

    const descInput = screen.getByLabelText(/Transaction Description/i)
    await user.clear(descInput)
    await user.type(descInput, 'Invoice #1042')

    const submitBtn = screen.getByRole('button', { name: /Submit Payment/i })
    await user.click(submitBtn)

    await waitFor(() => {
      expect(createPaymentSpy).toHaveBeenCalledTimes(1)
    })

    const callArgs = createPaymentSpy.mock.calls[0][0]
    expect(callArgs.request.amount).toBe(250)
    expect(callArgs.request.currency).toBe('USD')
    expect(callArgs.request.description).toBe('Invoice #1042')
    expect(callArgs.userId).toBe(mockUserId)
    expect(callArgs.idempotencyKey).toBeDefined()
    expect(callArgs.idempotencyKey.length).toBeGreaterThan(10)

    expect(await screen.findByText(/Payment Created Successfully/i)).toBeInTheDocument()
  })

  it.each(['123', '$$$', ' A '])('rejects currency "%s" before calling the API', async (currency) => {
    setMockAuthSession()
    const user = userEvent.setup()
    const createPaymentSpy = vi.spyOn(paymentsApi, 'createPayment')

    render(
      <MemoryRouter>
        <AuthProvider>
          <CreatePaymentPage />
        </AuthProvider>
      </MemoryRouter>
    )

    // The dropdown only offers valid codes, so add an invalid option to it.
    const currencySelect = screen.getByRole('combobox')
    currencySelect.append(new Option('Invalid', currency))
    await user.selectOptions(currencySelect, 'Invalid')

    await user.click(screen.getByRole('button', { name: /Submit Payment/i }))

    expect(await screen.findByText('Currency must be exactly 3 letters')).toBeInTheDocument()
    expect(createPaymentSpy).not.toHaveBeenCalled()
  })

  it('creates an INR payment chosen from the currency dropdown', async () => {
    setMockAuthSession()
    const user = userEvent.setup()
    const createPaymentSpy = vi.spyOn(paymentsApi, 'createPayment').mockResolvedValueOnce({
      paymentId: 'c83f3e1a-1111-2222-3333-444455556666',
      userId: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
      amount: 150.0,
      currency: 'INR',
      status: 'PENDING',
      description: null,
      createdAt: new Date().toISOString(),
      updatedAt: null,
    })

    render(
      <MemoryRouter>
        <AuthProvider>
          <CreatePaymentPage />
        </AuthProvider>
      </MemoryRouter>
    )

    await user.selectOptions(screen.getByRole('combobox'), 'INR (₹)')
    await user.click(screen.getByRole('button', { name: /Submit Payment/i }))

    expect(await screen.findByText(/Payment Created Successfully/i)).toBeInTheDocument()
    expect(createPaymentSpy.mock.calls[0][0].request.currency).toBe('INR')
    expect(screen.getAllByText(/₹150\.00/).length).toBeGreaterThan(0)
  })

  it('3. renders empty state when no payments have been processed', () => {
    setMockAuthSession()

    render(
      <MemoryRouter>
        <AuthProvider>
          <PaymentsListPage />
        </AuthProvider>
      </MemoryRouter>
    )

    expect(screen.getByText(/No payments recorded/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Create First Payment/i })).toBeInTheDocument()
  })

  it('4. displays populated payment list with status badges and formatted amounts', () => {
    const mockUserId = '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d'
    setMockAuthSession(mockUserId)

    const samplePayment: PaymentResponse = {
      paymentId: 'c83f3e1a-9999-8888-7777-111122223333',
      userId: mockUserId,
      amount: 1500.5,
      currency: 'USD',
      status: 'SUCCESS',
      description: 'Enterprise Cloud License',
      createdAt: '2026-10-11T12:00:00Z',
      updatedAt: null,
    }

    saveTrackedPayment(mockUserId, samplePayment)

    render(
      <MemoryRouter>
        <AuthProvider>
          <PaymentsListPage />
        </AuthProvider>
      </MemoryRouter>
    )

    expect(screen.getByText('$1,500.50')).toBeInTheDocument()
    expect(screen.getAllByText('Success').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('Enterprise Cloud License')).toBeInTheDocument()
  })

  it('5. allows direct lookup of payment by UUID and tracks result', async () => {
    const mockUserId = '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d'
    setMockAuthSession(mockUserId)
    const user = userEvent.setup()

    const lookedUpPayment: PaymentResponse = {
      paymentId: '550e8400-e29b-41d4-a716-446655440000',
      userId: mockUserId,
      amount: 450.0,
      currency: 'EUR',
      status: 'PENDING',
      description: 'Consulting Retainer',
      createdAt: new Date().toISOString(),
      updatedAt: null,
    }

    const getPaymentSpy = vi.spyOn(paymentsApi, 'getPayment').mockResolvedValueOnce(lookedUpPayment)

    render(
      <MemoryRouter>
        <AuthProvider>
          <PaymentsListPage />
        </AuthProvider>
      </MemoryRouter>
    )

    const lookupInput = screen.getByPlaceholderText(/Paste exact Payment UUID/i)
    await user.type(lookupInput, '550e8400-e29b-41d4-a716-446655440000')

    const lookupBtn = screen.getByRole('button', { name: /Query Microservice/i })
    await user.click(lookupBtn)

    await waitFor(() => {
      expect(getPaymentSpy).toHaveBeenCalledWith({
        paymentId: '550e8400-e29b-41d4-a716-446655440000',
        userId: mockUserId,
      })
    })

    expect(await screen.findByText('€450.00')).toBeInTheDocument()
  })
})

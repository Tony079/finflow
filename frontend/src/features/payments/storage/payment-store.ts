import type { PaymentResponse } from '../../../types/api'

const STORAGE_PREFIX = 'finflow_user_payments_'

export function getTrackedPayments(userId: string | null): PaymentResponse[] {
  if (!userId) return []
  try {
    const raw = sessionStorage.getItem(`${STORAGE_PREFIX}${userId}`)
    if (!raw) return []
    const parsed = JSON.parse(raw) as PaymentResponse[]
    return Array.isArray(parsed) ? parsed : []
  } catch (err) {
    console.error('Failed to read tracked payments:', err)
    return []
  }
}

export function saveTrackedPayment(userId: string | null, payment: PaymentResponse): PaymentResponse[] {
  if (!userId) return []
  try {
    const current = getTrackedPayments(userId)
    const existingIndex = current.findIndex((p) => p.paymentId === payment.paymentId)

    let updated: PaymentResponse[]
    if (existingIndex >= 0) {
      updated = [...current]
      updated[existingIndex] = payment
    } else {
      updated = [payment, ...current]
    }

    sessionStorage.setItem(`${STORAGE_PREFIX}${userId}`, JSON.stringify(updated))
    return updated
  } catch (err) {
    console.error('Failed to save tracked payment:', err)
    return getTrackedPayments(userId)
  }
}

export function updateTrackedPaymentsBatch(userId: string | null, payments: PaymentResponse[]): void {
  if (!userId) return
  try {
    sessionStorage.setItem(`${STORAGE_PREFIX}${userId}`, JSON.stringify(payments))
  } catch (err) {
    console.error('Failed to batch save tracked payments:', err)
  }
}

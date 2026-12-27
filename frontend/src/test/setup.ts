import '@testing-library/jest-dom'
import { vi, afterEach } from 'vitest'
import { setApiAuthTokens } from '../lib/api-client'

// Mock ResizeObserver for Recharts / layout responsiveness
class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
window.ResizeObserver = ResizeObserverMock

// Mock crypto.randomUUID
if (!window.crypto?.randomUUID) {
  Object.defineProperty(window, 'crypto', {
    value: {
      randomUUID: () => '11111111-2222-3333-4444-555555555555',
    },
    writable: true,
  })
}

// Cleanup sessionStorage and in-memory tokens after each test
afterEach(() => {
  sessionStorage.clear()
  setApiAuthTokens({ accessToken: null })
  vi.clearAllMocks()
})

import axios, { type AxiosInstance, type InternalAxiosRequestConfig } from 'axios'
import { normalizeApiError } from './errors'
import { extractUserIdFromToken } from './jwt'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080'

// Token storage key
export const ACCESS_TOKEN_KEY = 'finflow_access_token'
export const REFRESH_TOKEN_KEY = 'finflow_refresh_token'
export const SESSION_USER_ID_KEY = 'finflow_user_id'

// In-memory token reference for highest security and fast access
let currentAccessToken: string | null = null
let currentUserId: string | null = null

// Session expiration callback listener
type AuthErrorCallback = () => void
let onAuthErrorCallback: AuthErrorCallback | null = null

export function registerAuthErrorCallback(callback: AuthErrorCallback) {
  onAuthErrorCallback = callback
}

export function setApiAuthTokens(tokens: { accessToken: string | null; refreshToken?: string | null }) {
  currentAccessToken = tokens.accessToken
  if (tokens.accessToken) {
    sessionStorage.setItem(ACCESS_TOKEN_KEY, tokens.accessToken)
    const extractedId = extractUserIdFromToken(tokens.accessToken)
    if (extractedId) {
      currentUserId = extractedId
      sessionStorage.setItem(SESSION_USER_ID_KEY, extractedId)
    }
    if (tokens.refreshToken) {
      sessionStorage.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken)
    }
  } else {
    currentAccessToken = null
    currentUserId = null
    sessionStorage.removeItem(ACCESS_TOKEN_KEY)
    sessionStorage.removeItem(REFRESH_TOKEN_KEY)
    sessionStorage.removeItem(SESSION_USER_ID_KEY)
  }
}

export function initializeApiTokensFromStorage(): {
  accessToken: string | null
  refreshToken: string | null
  userId: string | null
} {
  const token = sessionStorage.getItem(ACCESS_TOKEN_KEY)
  const refreshToken = sessionStorage.getItem(REFRESH_TOKEN_KEY)
  const storedUserId = sessionStorage.getItem(SESSION_USER_ID_KEY)

  if (token) {
    currentAccessToken = token
    currentUserId = storedUserId || extractUserIdFromToken(token)
  }

  return {
    accessToken: currentAccessToken,
    refreshToken,
    userId: currentUserId,
  }
}

export const apiClient: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
})

// Request interceptor: attach Bearer token and User-Id header
apiClient.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    // 1. Bearer Token
    const token = currentAccessToken || sessionStorage.getItem(ACCESS_TOKEN_KEY)
    if (token && !config.headers.Authorization) {
      config.headers.Authorization = `Bearer ${token}`
    }

    // 2. User-Id Header required by Payment Service downstream
    const userId = currentUserId || sessionStorage.getItem(SESSION_USER_ID_KEY)
    if (userId && !config.headers['User-Id']) {
      config.headers['User-Id'] = userId
    }

    return config
  },
  (error) => Promise.reject(normalizeApiError(error))
)

// Response interceptor: error normalization and 401 handling
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const normalized = normalizeApiError(error)

    if (normalized.status === 401) {
      // Avoid firing auth error loop for the login or register endpoints themselves
      const requestUrl = error.config?.url || ''
      const isAuthEndpoint = requestUrl.includes('/api/v1/auth/login') || requestUrl.includes('/api/v1/auth/register')

      if (!isAuthEndpoint && onAuthErrorCallback) {
        onAuthErrorCallback()
      }
    }

    return Promise.reject(normalized)
  }
)

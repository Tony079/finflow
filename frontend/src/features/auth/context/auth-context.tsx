import React, { createContext, useState, useEffect, useCallback } from 'react'
import {
  setApiAuthTokens,
  initializeApiTokensFromStorage,
  registerAuthErrorCallback,
} from '../../../lib/api-client'
import { decodeJwt, isTokenExpired } from '../../../lib/jwt'
import { authApi } from '../api/auth-api'
import type { LoginRequest, RegisterRequest } from '../../../types/api'

export interface AuthUser {
  userId: string | null
  email: string | null
}

export interface AuthContextType {
  user: AuthUser | null
  accessToken: string | null
  refreshToken: string | null
  isAuthenticated: boolean
  isLoading: boolean
  expiresAt: number | null
  login: (credentials: LoginRequest) => Promise<void>
  registerUser: (data: RegisterRequest) => Promise<void>
  logout: () => void
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined)

const STORED_EMAIL_KEY = 'finflow_user_email'

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Synchronous initialization from storage
  const [session, setSession] = useState<{
    accessToken: string | null
    refreshToken: string | null
    user: AuthUser | null
    expiresAt: number | null
  }>(() => {
    const { accessToken: storedToken, refreshToken: storedRefresh, userId: storedId } = initializeApiTokensFromStorage()

    if (storedToken && !isTokenExpired(storedToken)) {
      const decoded = decodeJwt(storedToken)
      const storedEmail = typeof window !== 'undefined' ? sessionStorage.getItem(STORED_EMAIL_KEY) : null
      return {
        accessToken: storedToken,
        refreshToken: storedRefresh,
        user: {
          userId: storedId || decoded?.sub || null,
          email: storedEmail || null,
        },
        expiresAt: decoded?.exp ? decoded.exp * 1000 : null,
      }
    }

    return {
      accessToken: null,
      refreshToken: null,
      user: null,
      expiresAt: null,
    }
  })

  const clearSession = useCallback(() => {
    setApiAuthTokens({ accessToken: null })
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem(STORED_EMAIL_KEY)
    }
    setSession({
      accessToken: null,
      refreshToken: null,
      user: null,
      expiresAt: null,
    })
  }, [])

  // Register 401 callback from API client
  useEffect(() => {
    registerAuthErrorCallback(() => {
      clearSession()
    })
  }, [clearSession])

  const login = async (credentials: LoginRequest) => {
    const response = await authApi.login(credentials)
    setApiAuthTokens({
      accessToken: response.accessToken,
      refreshToken: response.refreshToken,
    })

    const decoded = decodeJwt(response.accessToken)
    const userId = decoded?.sub || null

    if (typeof window !== 'undefined') {
      sessionStorage.setItem(STORED_EMAIL_KEY, credentials.email)
    }

    const calculatedExpiresAt = decoded?.exp ? decoded.exp * 1000 : Date.now() + response.expiresIn * 1000

    setSession({
      accessToken: response.accessToken,
      refreshToken: response.refreshToken,
      user: {
        userId,
        email: credentials.email,
      },
      expiresAt: calculatedExpiresAt,
    })
  }

  const registerUser = async (data: RegisterRequest) => {
    await authApi.register(data)
    await login({
      email: data.email,
      password: data.password,
    })
  }

  const logout = () => {
    clearSession()
  }

  return (
    <AuthContext.Provider
      value={{
        user: session.user,
        accessToken: session.accessToken,
        refreshToken: session.refreshToken,
        isAuthenticated: !!session.accessToken && !isTokenExpired(session.accessToken, 0),
        isLoading: false,
        expiresAt: session.expiresAt,
        login,
        registerUser,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export { useAuth } from './use-auth'

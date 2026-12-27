import axios, { AxiosError } from 'axios'
import type { ApiErrorResponse } from '../types/api'

export class AppError extends Error {
  public status: number
  public errorType: string
  public path?: string
  public validationErrors?: Record<string, string>
  public isNetworkError: boolean
  public isAuthError: boolean

  constructor(params: {
    message: string
    status?: number
    errorType?: string
    path?: string
    validationErrors?: Record<string, string>
    isNetworkError?: boolean
    isAuthError?: boolean
  }) {
    super(params.message)
    this.name = 'AppError'
    this.status = params.status || 500
    this.errorType = params.errorType || 'UnknownError'
    this.path = params.path
    this.validationErrors = params.validationErrors
    this.isNetworkError = !!params.isNetworkError
    this.isAuthError = !!params.isAuthError || params.status === 401 || params.status === 403
  }
}

/**
 * Normalizes an unknown error or AxiosError into a typed AppError
 */
export function normalizeApiError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error
  }

  if (axios.isAxiosError(error)) {
    const axiosError = error as AxiosError<ApiErrorResponse>

    // 1. Backend returned structured ApiErrorResponse
    if (axiosError.response?.data && typeof axiosError.response.data === 'object') {
      const data = axiosError.response.data
      return new AppError({
        message: data.message || axiosError.message || 'An error occurred while communicating with the service',
        status: data.status || axiosError.response.status,
        errorType: data.error || 'ApiError',
        path: data.path,
        validationErrors: data.validationErrors,
        isAuthError: axiosError.response.status === 401 || axiosError.response.status === 403,
      })
    }

    // 2. Gateway or HTTP status without custom body
    if (axiosError.response) {
      const status = axiosError.response.status
      let message = axiosError.message
      if (status === 401) message = 'Session expired or invalid credentials.'
      if (status === 403) message = 'Access forbidden.'
      if (status === 404) message = 'Requested resource not found.'
      if (status === 502 || status === 503) message = 'API Gateway could not reach downstream microservice.'

      return new AppError({
        message,
        status,
        errorType: `HttpStatus${status}`,
        isAuthError: status === 401 || status === 403,
      })
    }

    // 3. Network connection refused or timeout
    if (axiosError.request) {
      return new AppError({
        message: 'Unable to connect to FinFlow API Gateway (localhost:8080). Please ensure the gateway is running.',
        status: 0,
        errorType: 'NetworkError',
        isNetworkError: true,
      })
    }
  }

  if (error instanceof Error) {
    return new AppError({
      message: error.message,
      errorType: error.name,
    })
  }

  return new AppError({
    message: 'An unexpected error occurred.',
    errorType: 'Unknown',
  })
}

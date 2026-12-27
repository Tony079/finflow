import { apiClient } from '../../../lib/api-client'
import type { LoginRequest, LoginResponse, RegisterRequest, RegisterResponse, UserMeResponse } from '../../../types/api'

export const authApi = {
  /**
   * Authenticates user credentials against Auth Service through API Gateway
   * Contract: POST /api/v1/auth/login
   */
  async login(payload: LoginRequest): Promise<LoginResponse> {
    const response = await apiClient.post<LoginResponse>('/api/v1/auth/login', payload)
    return response.data
  },

  /**
   * Registers a new account in Auth Service through API Gateway
   * Contract: POST /api/v1/auth/register
   */
  async register(payload: RegisterRequest): Promise<RegisterResponse> {
    const response = await apiClient.post<RegisterResponse>('/api/v1/auth/register', payload)
    return response.data
  },

  /**
   * Retrieves authenticated user identity using Bearer token
   * Contract: GET /api/v1/auth/me
   */
  async getMe(): Promise<UserMeResponse> {
    const response = await apiClient.get<UserMeResponse>('/api/v1/auth/me')
    return response.data
  },
}

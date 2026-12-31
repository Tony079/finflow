import React, { useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Eye, EyeOff, Lock, Mail, ArrowRight, ShieldCheck, Sparkles, UserPlus } from 'lucide-react'
import { useAuth } from '../context/auth-context'
import { Button } from '../../../components/ui/Button'
import { Input } from '../../../components/ui/Input'
import { Alert } from '../../../components/ui/Alert'
import { Card, CardContent } from '../../../components/ui/Card'
import { AppError } from '../../../lib/errors'

const loginSchema = z.object({
  email: z
    .string()
    .min(1, 'Email is required')
    .email('Please enter a valid email address'),
  password: z
    .string()
    .min(1, 'Password is required')
    .min(6, 'Password must be at least 6 characters'),
})

const registerSchema = z.object({
  email: z
    .string()
    .min(1, 'Email is required')
    .email('Please enter a valid email address')
    .max(255, 'Email cannot exceed 255 characters'),
  password: z
    .string()
    .min(8, 'Password must be between 8 and 72 characters')
    .max(72, 'Password must be between 8 and 72 characters'),
  confirmPassword: z.string().min(1, 'Please confirm your password'),
}).refine((data) => data.password === data.confirmPassword, {
  message: 'Passwords do not match',
  path: ['confirmPassword'],
})

type LoginFormData = z.infer<typeof loginSchema>
type RegisterFormData = z.infer<typeof registerSchema>

export const LoginPage: React.FC = () => {
  const { login, registerUser } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [showPassword, setShowPassword] = useState(false)
  const [authError, setAuthError] = useState<string | null>(null)
  const [isRegisterMode, setIsRegisterMode] = useState(false)
  const [successNotice, setSuccessNotice] = useState<string | null>(null)

  // Redirect destination after login
  const from = (location.state as { from?: { pathname: string } })?.from?.pathname || '/'

  // Login form
  const {
    register: registerLoginField,
    handleSubmit: handleLoginSubmit,
    setValue: setLoginValue,
    formState: { errors: loginErrors, isSubmitting: isLoggingIn },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  })

  // Register form
  const {
    register: registerRegisterField,
    handleSubmit: handleRegisterSubmit,
    formState: { errors: registerErrors, isSubmitting: isRegistering },
  } = useForm<RegisterFormData>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      email: '',
      password: '',
      confirmPassword: '',
    },
  })

  const onLoginSubmit = async (data: LoginFormData) => {
    try {
      setAuthError(null)
      await login(data)
      navigate(from, { replace: true })
    } catch (err) {
      if (err instanceof AppError) {
        setAuthError(err.message)
      } else {
        setAuthError('Authentication failed. Please verify credentials.')
      }
    }
  }

  const onRegisterSubmit = async (data: RegisterFormData) => {
    try {
      setAuthError(null)
      await registerUser({
        email: data.email,
        password: data.password,
      })
      navigate('/', { replace: true })
    } catch (err) {
      if (err instanceof AppError) {
        setAuthError(err.message)
      } else {
        setAuthError('Registration failed. Please try again.')
      }
    }
  }

  const fillDemoCredentials = () => {
    setLoginValue('email', 'admin@finflow.io')
    setLoginValue('password', 'Password123!')
    setAuthError(null)
    setSuccessNotice('Populated demo credentials for local evaluation')
  }

  return (
    <div className="min-h-screen bg-slate-900 flex flex-col justify-center py-12 sm:px-6 lg:px-8 relative overflow-hidden">
      {/* Subtle background tech pattern */}
      <div className="absolute inset-0 bg-[radial-gradient(#312e81_1px,transparent_1px)] [background-size:24px_24px] opacity-20 pointer-events-none" />

      <div className="sm:mx-auto sm:w-full sm:max-w-md relative z-10 text-center px-4">
        {/* Brand Logo */}
        <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-indigo-600 shadow-xl mb-4 border border-indigo-500/30">
          <span className="text-2xl font-bold text-white tracking-wider">FF</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">FinFlow</h1>
        <p className="mt-2 text-sm text-slate-400">
          Digital Payments & Financial Operations Microservices Platform
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md relative z-10 px-4">
        <Card className="border-slate-800 bg-slate-950/90 shadow-2xl backdrop-blur-md">
          {/* Card Header Switcher */}
          <div className="px-6 pt-6 pb-2 border-b border-slate-800/80 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-white">
              {isRegisterMode ? 'Create FinFlow Account' : 'Sign In to FinFlow'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setIsRegisterMode(!isRegisterMode)
                setAuthError(null)
                setSuccessNotice(null)
              }}
              className="text-xs text-indigo-400 hover:text-indigo-300 font-medium transition-colors"
            >
              {isRegisterMode ? 'Back to Sign In' : 'Need an account?'}
            </button>
          </div>

          <CardContent className="p-6 space-y-5">
            {/* Error Banner */}
            {authError && (
              <Alert variant="danger" title="Authentication Error">
                {authError}
              </Alert>
            )}

            {/* Success / Notice Banner */}
            {successNotice && !authError && (
              <Alert variant="info" title="Demo Hint">
                {successNotice}
              </Alert>
            )}

            {/* Login Form */}
            {!isRegisterMode && (
              <form onSubmit={handleLoginSubmit(onLoginSubmit)} className="space-y-4" noValidate>
                <Input
                  label="Business Email"
                  type="email"
                  autoComplete="email"
                  placeholder="operator@finflow.io"
                  leftElement={<Mail className="w-4 h-4" />}
                  error={loginErrors.email?.message}
                  {...registerLoginField('email')}
                />

                <Input
                  label="Password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="••••••••••••"
                  leftElement={<Lock className="w-4 h-4" />}
                  rightElement={
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="p-1 hover:text-slate-200 transition-colors cursor-pointer"
                      title={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  }
                  error={loginErrors.password?.message}
                  {...registerLoginField('password')}
                />

                <div className="pt-2">
                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    className="w-full"
                    isLoading={isLoggingIn}
                    rightIcon={<ArrowRight className="w-4 h-4" />}
                  >
                    Authenticate with API Gateway
                  </Button>
                </div>
              </form>
            )}

            {/* Register Form */}
            {isRegisterMode && (
              <form onSubmit={handleRegisterSubmit(onRegisterSubmit)} className="space-y-4" noValidate>
                <Input
                  label="Work Email"
                  type="email"
                  placeholder="name@company.com"
                  leftElement={<Mail className="w-4 h-4" />}
                  error={registerErrors.email?.message}
                  {...registerRegisterField('email')}
                />

                <Input
                  label="Password (min 8 characters)"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="At least 8 characters"
                  leftElement={<Lock className="w-4 h-4" />}
                  error={registerErrors.password?.message}
                  {...registerRegisterField('password')}
                />

                <Input
                  label="Confirm Password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Repeat your password"
                  leftElement={<Lock className="w-4 h-4" />}
                  error={registerErrors.confirmPassword?.message}
                  {...registerRegisterField('confirmPassword')}
                />

                <div className="pt-2">
                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    className="w-full"
                    isLoading={isRegistering}
                    leftIcon={<UserPlus className="w-4 h-4" />}
                  >
                    Register Account (`/api/v1/auth/register`)
                  </Button>
                </div>
              </form>
            )}

            {/* Quick Helper for Interviews & Testing */}
            <div className="pt-4 border-t border-slate-800 flex flex-col gap-2">
              <button
                type="button"
                onClick={fillDemoCredentials}
                className="flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-xs text-slate-300 border border-slate-700/60 transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                <span>Fill sample operator credentials</span>
              </button>
              <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>Routes through API Gateway (:8080) to Auth Service (:8083)</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

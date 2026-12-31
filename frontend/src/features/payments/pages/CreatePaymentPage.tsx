import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import {
  CreditCard,
  Key,
  RotateCw,
  ArrowRight,
  ShieldAlert,
  CheckCircle2,
  DollarSign,
  Copy,
  Check,
} from 'lucide-react'
import { useAuth } from '../../auth/context/auth-context'
import { paymentsApi } from '../api/payments-api'
import { saveTrackedPayment } from '../storage/payment-store'
import { PageHeader } from '../../../components/layout/PageHeader'
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '../../../components/ui/Card'
import { Button } from '../../../components/ui/Button'
import { Input } from '../../../components/ui/Input'
import { Alert } from '../../../components/ui/Alert'
import { AppError } from '../../../lib/errors'
import { formatCurrency } from '../../../lib/formatters'
import type { PaymentResponse } from '../../../types/api'

// Exact backend validation rules matching CreatePaymentRequest.java:
// amount: @NotNull, @DecimalMin("0.01")
// currency: @NotNull, @Pattern("[A-Za-z]{3}")
// description: @Size(max=255)
const createPaymentSchema = z.object({
  amount: z
    .number({ invalid_type_error: 'Amount must be a valid number' })
    .positive('Amount must be greater than zero')
    .min(0.01, 'Minimum amount is 0.01'),
  currency: z
    .string()
    .min(1, 'Currency is required')
    .regex(/^[A-Za-z]{3}$/, 'Currency must be exactly 3 letters')
    .toUpperCase(),
  description: z
    .string()
    .max(255, 'Description cannot exceed 255 characters')
    .optional(),
})

type CreatePaymentFormData = z.infer<typeof createPaymentSchema>

function generateUuidV4(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

export const CreatePaymentPage: React.FC = () => {
  const { user } = useAuth()

  // Idempotency Key state
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => generateUuidV4())
  const [copiedKey, setCopiedKey] = useState(false)

  // Submission feedback
  const [submissionError, setSubmissionError] = useState<string | null>(null)
  const [validationErrors, setValidationErrors] = useState<Record<string, string> | undefined>(undefined)
  const [createdPayment, setCreatedPayment] = useState<PaymentResponse | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isDuplicateDetected, setIsDuplicateDetected] = useState(false)

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<CreatePaymentFormData>({
    resolver: zodResolver(createPaymentSchema),
    defaultValues: {
      amount: 150.0,
      currency: 'USD',
      description: 'Consulting Services Invoice #4092',
    },
  })

  const handleRegenerateKey = () => {
    setIdempotencyKey(generateUuidV4())
    setCreatedPayment(null)
    setSubmissionError(null)
    setIsDuplicateDetected(false)
  }

  const handleCopyKey = () => {
    navigator.clipboard.writeText(idempotencyKey)
    setCopiedKey(true)
    setTimeout(() => setCopiedKey(false), 2000)
  }

  const onSubmit = async (data: CreatePaymentFormData) => {
    setIsSubmitting(true)
    setSubmissionError(null)
    setValidationErrors(undefined)
    setIsDuplicateDetected(false)

    try {
      const response = await paymentsApi.createPayment({
        request: {
          amount: Number(data.amount),
          currency: data.currency.trim().toUpperCase(),
          description: data.description?.trim() || undefined,
        },
        idempotencyKey,
        userId: user?.userId || undefined,
      })

      // Track in user session
      saveTrackedPayment(user?.userId || null, response)
      setCreatedPayment(response)

      // Check if this was an existing idempotent payment (e.g. if createdAt is significantly in the past)
      if (response.createdAt) {
        const paymentTime = new Date(response.createdAt).getTime()
        const now = new Date().getTime()
        if (Math.abs(now - paymentTime) > 10000) {
          setIsDuplicateDetected(true)
        }
      }
    } catch (err) {
      if (err instanceof AppError) {
        setSubmissionError(err.message)
        setValidationErrors(err.validationErrors)
      } else {
        setSubmissionError('Payment execution failed. Please verify API Gateway connection.')
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  // Pre-configured test scenarios for interview demonstrations
  const setDemoPreset = (amount: number, desc: string) => {
    setValue('amount', amount)
    setValue('description', desc)
    setValue('currency', 'USD')
    handleRegenerateKey()
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <PageHeader
        title="Execute Payment"
        description="Initiate a secure transaction through the API Gateway with guaranteed idempotency and Outbox pattern publishing."
        actions={
          <Link to="/payments">
            <Button variant="outline" size="sm">
              Back to Transactions
            </Button>
          </Link>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Form Container */}
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Payment Request Specification</CardTitle>
              <CardDescription>
                Submits to <span className="font-mono text-slate-800">POST /api/v1/payments</span>
              </CardDescription>
            </CardHeader>

            <form onSubmit={handleSubmit(onSubmit)} noValidate>
              <CardContent className="space-y-5">
                {/* Idempotency Key Section */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700 uppercase tracking-wide flex items-center gap-1.5">
                      <Key className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Idempotency-Key (Header)</span>
                    </label>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={handleCopyKey}
                        className="p-1 text-slate-400 hover:text-slate-700 transition-colors"
                        title="Copy key"
                      >
                        {copiedKey ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={handleRegenerateKey}
                        className="inline-flex items-center gap-1 text-xs text-indigo-600 hover:text-indigo-800 font-medium px-2 py-0.5 rounded hover:bg-indigo-50"
                        title="Generate a new UUID key for a fresh transaction"
                      >
                        <RotateCw className="w-3 h-3" />
                        <span>New Key</span>
                      </button>
                    </div>
                  </div>
                  <div className="font-mono text-xs text-slate-800 bg-white p-2 rounded-lg border border-slate-200 truncate select-all">
                    {idempotencyKey}
                  </div>
                  <p className="text-[11px] text-slate-500 leading-tight">
                    Retrying after network failures reuses this exact key. Re-submitting the same key returns the existing payment safely without duplicate charges.
                  </p>
                </div>

                {/* Amount & Currency Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <Input
                      label="Payment Amount"
                      type="number"
                      step="0.01"
                      min="0.01"
                      placeholder="0.00"
                      leftElement={<DollarSign className="w-4 h-4" />}
                      error={errors.amount?.message || validationErrors?.amount}
                      {...register('amount', { valueAsNumber: true })}
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 tracking-wide uppercase mb-1.5">
                      Currency <span className="text-rose-500">*</span>
                    </label>
                    <select
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                      {...register('currency')}
                    >
                      <option value="USD">USD ($)</option>
                      <option value="EUR">EUR (€)</option>
                      <option value="GBP">GBP (£)</option>
                      <option value="CAD">CAD ($)</option>
                      <option value="JPY">JPY (¥)</option>
                      <option value="INR">INR (₹)</option>
                    </select>
                    {(errors.currency || validationErrors?.currency) && (
                      <p className="text-xs text-rose-600 font-medium mt-1">
                        {errors.currency?.message || validationErrors?.currency}
                      </p>
                    )}
                  </div>
                </div>

                {/* Description Field */}
                <div>
                  <Input
                    label="Transaction Description"
                    placeholder="e.g. Server hosting renewal invoice #9401"
                    maxLength={255}
                    error={errors.description?.message || validationErrors?.description}
                    helperText="Optional reference or invoice notes (max 255 chars)."
                    {...register('description')}
                  />
                </div>

                {/* Submission Error Banner */}
                {submissionError && (
                  <Alert variant="danger" title="Payment Submission Failed">
                    {submissionError}
                  </Alert>
                )}

                {/* Successful Result Banner */}
                {createdPayment && (
                  <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-3 animate-fadeIn">
                    <div className="flex items-center gap-2 text-emerald-800 font-semibold text-sm">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      <span>
                        {isDuplicateDetected
                          ? 'Idempotent Match Returned (No duplicate charge)'
                          : 'Payment Created Successfully'}
                      </span>
                    </div>
                    <div className="text-xs text-slate-700 space-y-1 bg-white/70 p-3 rounded-lg border border-emerald-200/60 font-mono">
                      <div>Payment ID: <strong className="text-slate-900">{createdPayment.paymentId}</strong></div>
                      <div>Status: <span className="text-amber-600 font-bold">{createdPayment.status}</span></div>
                      <div>Amount: {formatCurrency(createdPayment.amount, createdPayment.currency)}</div>
                      <div>Created: {createdPayment.createdAt}</div>
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <Link to={`/payments/${createdPayment.paymentId}`}>
                        <Button size="sm" variant="primary" rightIcon={<ArrowRight className="w-3.5 h-3.5" />}>
                          View Payment Details & Fraud State
                        </Button>
                      </Link>
                      <Button size="sm" variant="outline" onClick={handleRegenerateKey}>
                        New Transaction
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>

              <CardFooter className="justify-between">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleRegenerateKey}
                  disabled={isSubmitting}
                >
                  Reset Form
                </Button>

                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  isLoading={isSubmitting}
                  leftIcon={<CreditCard className="w-4 h-4" />}
                >
                  Submit Payment
                </Button>
              </CardFooter>
            </form>
          </Card>
        </div>

        {/* Right Column: Architectural Presets & Interview Showcase */}
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Architecture Demo Scenarios</CardTitle>
              <CardDescription>
                Test asynchronous Outbox and Fraud Service threshold behaviors:
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {/* Preset 1: Standard approved amount */}
              <button
                type="button"
                onClick={() => setDemoPreset(250.0, 'Standard customer SaaS subscription')}
                className="w-full text-left p-3 rounded-lg border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 transition-colors text-xs space-y-1"
              >
                <div className="font-semibold text-slate-800 flex items-center justify-between">
                  <span>Standard Payment</span>
                  <span className="text-emerald-600 font-mono">$250.00</span>
                </div>
                <p className="text-slate-500">
                  Amount &lt; $100,000. Fraud score: 10 (`APPROVED`).
                </p>
              </button>

              {/* Preset 2: Review threshold */}
              <button
                type="button"
                onClick={() => setDemoPreset(150000.0, 'Large capital equipment invoice')}
                className="w-full text-left p-3 rounded-lg border border-slate-200 hover:border-amber-300 hover:bg-amber-50/40 transition-colors text-xs space-y-1"
              >
                <div className="font-semibold text-slate-800 flex items-center justify-between">
                  <span>Manual Review Tier</span>
                  <span className="text-amber-600 font-mono">$150,000.00</span>
                </div>
                <p className="text-slate-500">
                  Amount &ge; $100,000. Fraud score: 60 (`REVIEW`).
                </p>
              </button>

              {/* Preset 3: Rejection threshold */}
              <button
                type="button"
                onClick={() => setDemoPreset(1200000.0, 'High-volume international settlement')}
                className="w-full text-left p-3 rounded-lg border border-slate-200 hover:border-rose-300 hover:bg-rose-50/40 transition-colors text-xs space-y-1"
              >
                <div className="font-semibold text-slate-800 flex items-center justify-between">
                  <span>Rejection Tier</span>
                  <span className="text-rose-600 font-mono">$1,200,000.00</span>
                </div>
                <p className="text-slate-500">
                  Amount &ge; $1,000,000. Fraud score: 100 (`REJECTED`).
                </p>
              </button>
            </CardContent>
          </Card>

          {/* Idempotency Technical Card */}
          <div className="p-4 rounded-xl bg-slate-900 text-slate-200 space-y-2 text-xs">
            <div className="flex items-center gap-2 text-indigo-400 font-semibold uppercase tracking-wider text-[11px]">
              <ShieldAlert className="w-4 h-4" />
              <span>Idempotency Pattern in Backend</span>
            </div>
            <p className="text-slate-400 leading-relaxed">
              In <strong className="text-slate-200">PaymentService.java</strong>, payment creation first queries:
            </p>
            <pre className="p-2 rounded bg-slate-950 font-mono text-[10px] text-emerald-400 overflow-x-auto">
              findByUserIdAndIdempotencyKey(userId, idempotencyKey)
            </pre>
            <p className="text-slate-400 leading-relaxed">
              If an existing record matches, it returns immediately without re-inserting or firing duplicate events. A PostgreSQL unique constraint on <code className="text-indigo-300 font-mono">(user_id, idempotency_key)</code> acts as the safety net against race conditions.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

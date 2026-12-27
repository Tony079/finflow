import React, { useState, useEffect } from 'react'
import { useParams, Link } from 'react-router-dom'
import {
  ArrowLeft,
  RefreshCw,
  Copy,
  Check,
  CheckCircle2,
  Clock,
  ShieldAlert,
  Zap,
  Cpu,
} from 'lucide-react'
import { useAuth } from '../../auth/context/auth-context'
import { paymentsApi } from '../api/payments-api'
import { saveTrackedPayment } from '../storage/payment-store'
import { PageHeader } from '../../../components/layout/PageHeader'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../../../components/ui/Card'
import { Button } from '../../../components/ui/Button'
import { Badge } from '../../../components/ui/Badge'
import { Alert } from '../../../components/ui/Alert'
import { Skeleton } from '../../../components/ui/Skeleton'
import { AppError } from '../../../lib/errors'
import { formatCurrency, formatDate, getPaymentStatusConfig } from '../../../lib/formatters'
import type { PaymentResponse, PaymentStatus } from '../../../types/api'

export const PaymentDetailPage: React.FC = () => {
  const { paymentId } = useParams<{ paymentId: string }>()
  const { user } = useAuth()

  const [payment, setPayment] = useState<PaymentResponse | null>(null)
  const [isLoading, setIsLoading] = useState<boolean>(true)
  const [error, setError] = useState<string | null>(null)
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false)
  const [copiedId, setCopiedId] = useState(false)

  const fetchPaymentDetails = React.useCallback(async (showLoadingState = true) => {
    if (!paymentId) return

    if (showLoadingState) setIsLoading(true)
    else setIsRefreshing(true)
    setError(null)

    try {
      const data = await paymentsApi.getPayment({
        paymentId,
        userId: user?.userId || undefined,
      })
      setPayment(data)
      saveTrackedPayment(user?.userId || null, data)
    } catch (err) {
      if (err instanceof AppError) {
        if (err.status === 404) {
          setError(`Payment with ID "${paymentId}" was not found or does not belong to your account.`)
        } else {
          setError(err.message)
        }
      } else {
        setError('Failed to retrieve payment details.')
      }
    } finally {
      setIsLoading(false)
      setIsRefreshing(false)
    }
  }, [paymentId, user?.userId])

  useEffect(() => {
    fetchPaymentDetails(true)
  }, [fetchPaymentDetails])

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text)
    setCopiedId(true)
    setTimeout(() => setCopiedId(false), 2000)
  }

  if (isLoading) {
    return (
      <div className="space-y-6 max-w-4xl mx-auto">
        <div className="h-8 w-48 bg-slate-200 rounded animate-pulse" />
        <Card className="p-8 space-y-6">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-48 w-full" />
        </Card>
      </div>
    )
  }

  if (error || !payment) {
    return (
      <div className="space-y-6 max-w-4xl mx-auto">
        <PageHeader
          title="Payment Not Found"
          actions={
            <Link to="/payments">
              <Button variant="outline" size="sm" leftIcon={<ArrowLeft className="w-4 h-4" />}>
                Back to Payments
              </Button>
            </Link>
          }
        />
        <Alert variant="danger" title="Lookup Failure">
          {error || 'Unable to load payment.'}
        </Alert>
        <div className="p-6 bg-white rounded-xl border border-slate-200 text-sm space-y-3">
          <h4 className="font-semibold text-slate-800">Troubleshooting:</h4>
          <ul className="list-disc list-inside text-slate-600 space-y-1 text-xs">
            <li>Ensure the Payment Service (:8081) and API Gateway (:8080) are active.</li>
            <li>In FinFlow, transactions are scoped to the authenticated user ID (<code className="font-mono">{user?.userId}</code>).</li>
            <li>Double-check that the requested UUID was submitted by this user account.</li>
          </ul>
        </div>
      </div>
    )
  }

  const statusConfig = getPaymentStatusConfig(payment.status as PaymentStatus)

  // Expected fraud rule tier based on the real FraudDetectionService.java code:
  const amount = Number(payment.amount)
  let predictedFraudTier = 'APPROVED (score: 10)'
  let predictedFraudColor = 'text-emerald-700 bg-emerald-50 border-emerald-200'
  if (amount >= 1000000) {
    predictedFraudTier = 'REJECTED (score: 100, exceeds $1,000,000 threshold)'
    predictedFraudColor = 'text-rose-700 bg-rose-50 border-rose-200'
  } else if (amount >= 100000) {
    predictedFraudTier = 'MANUAL REVIEW (score: 60, exceeds $100,000 threshold)'
    predictedFraudColor = 'text-amber-700 bg-amber-50 border-amber-200'
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <PageHeader
        title="Transaction Details"
        description="Verified record retrieved from Payment Service via API Gateway."
        badge={
          <Badge
            variant={
              payment.status === 'SUCCESS'
                ? 'success'
                : payment.status === 'PENDING'
                ? 'warning'
                : payment.status === 'FAILED'
                ? 'danger'
                : 'info'
            }
            dot
          >
            {statusConfig.label}
          </Badge>
        }
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => fetchPaymentDetails(false)}
              isLoading={isRefreshing}
              leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
            >
              Re-fetch from Gateway
            </Button>
            <Link to="/payments">
              <Button variant="ghost" size="sm" leftIcon={<ArrowLeft className="w-3.5 h-3.5" />}>
                All Payments
              </Button>
            </Link>
          </div>
        }
      />

      {/* Main Payment Card */}
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <CardTitle className="text-xl">
              {formatCurrency(payment.amount, payment.currency)}
            </CardTitle>
            <CardDescription>{payment.description || 'No description attached'}</CardDescription>
          </div>

          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-slate-500 bg-slate-100 px-2.5 py-1 rounded-md border border-slate-200">
              {payment.paymentId}
            </span>
            <button
              onClick={() => copyToClipboard(payment.paymentId)}
              className="p-1.5 rounded-md hover:bg-slate-100 text-slate-500 hover:text-slate-800 transition-colors"
              title="Copy UUID"
            >
              {copiedId ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>
        </CardHeader>

        <CardContent className="space-y-6">
          {/* Metadata Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 py-2 border-y border-slate-100">
            <div>
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                Status
              </span>
              <span className="text-sm font-semibold text-slate-800 mt-1 block">
                {payment.status}
              </span>
            </div>

            <div>
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                Currency
              </span>
              <span className="text-sm font-mono font-semibold text-slate-800 mt-1 block">
                {payment.currency}
              </span>
            </div>

            <div>
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                Created At
              </span>
              <span className="text-xs font-mono text-slate-700 mt-1 block">
                {formatDate(payment.createdAt)}
              </span>
            </div>

            <div>
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                Updated At
              </span>
              <span className="text-xs font-mono text-slate-700 mt-1 block">
                {payment.updatedAt ? formatDate(payment.updatedAt) : '—'}
              </span>
            </div>
          </div>

          {/* Redis Caching Metadata */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
            <div className="flex items-center gap-2 font-semibold text-slate-700">
              <Zap className="w-4 h-4 text-amber-500" />
              <span>Redis Cache Layer (`PaymentService.getPayment`)</span>
            </div>
            <p className="text-slate-600">
              This retrieval inspected Redis key:{' '}
              <code className="bg-slate-200/80 px-1 py-0.5 rounded font-mono text-[11px] text-slate-900">
                payment:{payment.userId}:{payment.paymentId}
              </code>
              . On a cache hit, response is returned in &lt;2ms. On a cache miss, data is read from PostgreSQL and cached for 10 minutes.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Asynchronous RabbitMQ Fraud Processing Architecture Card */}
      <Card className="border-indigo-100 shadow-md">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600">
                <Cpu className="w-5 h-5" />
              </div>
              <div>
                <CardTitle>Asynchronous Fraud Assessment Lifecycle</CardTitle>
                <CardDescription>
                  Event-Driven processing via RabbitMQ & Transactional Outbox
                </CardDescription>
              </div>
            </div>
            <Badge variant="info">RabbitMQ 4</Badge>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          <Alert variant="warning" title="Decoupled Architecture Disclosure">
            Fraud detection in FinFlow is executed **asynchronously** by a dedicated microservice (<code className="font-mono text-[11px]">fraud-service</code>). Payment creation and fraud scoring do not finish simultaneously. No REST endpoint currently queries <code className="font-mono text-[11px]">fraud_db</code> directly.
          </Alert>

          {/* Pipeline Steps */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Event Pipeline Steps:
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              {/* Step 1 */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800">1. Outbox Event</span>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                </div>
                <p className="text-slate-500 text-[11px]">
                  Payment and <code className="font-mono">PaymentCreated</code> outbox event saved atomically in <code className="font-mono">payment_db</code>.
                </p>
              </div>

              {/* Step 2 */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800">2. RabbitMQ Publish</span>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                </div>
                <p className="text-slate-500 text-[11px]">
                  Scheduled poller (<code className="font-mono">OutboxPublisher</code>) sends event to exchange <code className="font-mono">payment.events</code> every 5s.
                </p>
              </div>

              {/* Step 3 */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800">3. Inbox Evaluation</span>
                  <Clock className="w-4 h-4 text-amber-500" />
                </div>
                <p className="text-slate-500 text-[11px]">
                  <code className="font-mono">fraud-service</code> consumes from queue, idempotently deduplicates in <code className="font-mono">inbox_event</code>, and evaluates risk.
                </p>
              </div>
            </div>
          </div>

          {/* Rule Evaluation Card */}
          <div className="p-4 rounded-xl border bg-slate-900 text-slate-200 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-100 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-indigo-400" />
                Backend Fraud Evaluation Logic (`FraudDetectionService.java`):
              </span>
              <span className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold border ${predictedFraudColor}`}>
                {predictedFraudTier}
              </span>
            </div>
            <p className="text-slate-400 leading-relaxed text-[11px]">
              When <code className="text-indigo-300 font-mono">PaymentCreatedListener</code> processes this payment amount ({formatCurrency(payment.amount, payment.currency)}), it executes:
            </p>
            <div className="bg-slate-950 p-2.5 rounded font-mono text-[11px] text-slate-300 space-y-1">
              <div>• If amount &ge; 1,000,000: Risk 100 &rarr; <span className="text-rose-400">REJECTED</span></div>
              <div>• If amount &ge; 100,000: Risk 60 &rarr; <span className="text-amber-400">REVIEW</span></div>
              <div>• Otherwise: Risk 10 &rarr; <span className="text-emerald-400">APPROVED</span></div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

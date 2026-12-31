import React, { useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  CreditCard,
  Plus,
  Search,
  Filter,
  RefreshCw,
  ExternalLink,
  ArrowUpDown,
} from 'lucide-react'
import { useAuth } from '../../auth/context/auth-context'
import { getTrackedPayments, saveTrackedPayment } from '../storage/payment-store'
import { paymentsApi } from '../api/payments-api'
import { PageHeader } from '../../../components/layout/PageHeader'
import { Button } from '../../../components/ui/Button'
import { Badge } from '../../../components/ui/Badge'
import { Input } from '../../../components/ui/Input'
import { Alert } from '../../../components/ui/Alert'
import {
  TableContainer,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
} from '../../../components/ui/Table'
import { EmptyState } from '../../../components/feedback/EmptyState'
import { formatCurrency, formatDate, getPaymentStatusConfig, formatUuidShort } from '../../../lib/formatters'
import type { PaymentResponse, PaymentStatus } from '../../../types/api'

export const PaymentsListPage: React.FC = () => {
  const { user } = useAuth()
  const [payments, setPayments] = useState<PaymentResponse[]>(() =>
    getTrackedPayments(user?.userId || null)
  )
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('ALL')
  const [sortField, setSortField] = useState<'createdAt' | 'amount'>('createdAt')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc')
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [refreshMessage, setRefreshMessage] = useState<string | null>(null)

  // Quick lookup state
  const [lookupUuid, setLookupUuid] = useState('')
  const [lookupLoading, setLookupLoading] = useState(false)
  const [lookupError, setLookupError] = useState<string | null>(null)

  const handleRefreshAll = async () => {
    if (payments.length === 0) return
    setIsRefreshing(true)
    setRefreshMessage(null)

    try {
      let updatedCount = 0
      const updatedList: PaymentResponse[] = []

      for (const p of payments) {
        try {
          const fresh = await paymentsApi.getPayment({
            paymentId: p.paymentId,
            userId: user?.userId || undefined,
          })
          updatedList.push(fresh)
          saveTrackedPayment(user?.userId || null, fresh)
          updatedCount++
        } catch {
          updatedList.push(p)
        }
      }

      setPayments(updatedList)
      setRefreshMessage(`Refreshed ${updatedCount} payment records from backend`)
    } finally {
      setIsRefreshing(false)
    }
  }

  const handleDirectLookup = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = lookupUuid.trim()
    if (!trimmed) return

    setLookupLoading(true)
    setLookupError(null)

    try {
      const fetched = await paymentsApi.getPayment({
        paymentId: trimmed,
        userId: user?.userId || undefined,
      })
      const updated = saveTrackedPayment(user?.userId || null, fetched)
      setPayments(updated)
      setLookupUuid('')
      setRefreshMessage(`Successfully retrieved and tracked payment ${trimmed.slice(0, 8)}...`)
    } catch (err: any) {
      setLookupError(err.message || 'Payment not found on backend')
    } finally {
      setLookupLoading(false)
    }
  }

  // Filter and sort payments
  const filteredPayments = useMemo(() => {
    return payments
      .filter((p) => {
        // Status filter
        if (statusFilter !== 'ALL' && p.status !== statusFilter) return false

        // Search query
        if (searchQuery) {
          const q = searchQuery.toLowerCase()
          const matchId = p.paymentId.toLowerCase().includes(q)
          const matchDesc = p.description?.toLowerCase().includes(q) || false
          const matchCurrency = p.currency.toLowerCase().includes(q)
          if (!matchId && !matchDesc && !matchCurrency) return false
        }

        return true
      })
      .sort((a, b) => {
        if (sortField === 'amount') {
          return sortOrder === 'asc' ? a.amount - b.amount : b.amount - a.amount
        }
        const dateA = new Date(a.createdAt).getTime()
        const dateB = new Date(b.createdAt).getTime()
        return sortOrder === 'asc' ? dateA - dateB : dateB - dateA
      })
  }, [payments, statusFilter, searchQuery, sortField, sortOrder])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payment Transactions"
        description="Explore payments processed through the FinFlow Spring Boot API Gateway."
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleRefreshAll}
              isLoading={isRefreshing}
              leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
              disabled={payments.length === 0}
            >
              Sync with Backend
            </Button>
            <Link to="/payments/new">
              <Button variant="primary" size="sm" leftIcon={<Plus className="w-3.5 h-3.5" />}>
                New Payment
              </Button>
            </Link>
          </div>
        }
      />

      {/* Contract & Architecture Gap Notice */}
      <Alert variant="info" title="Microservice Architecture Notice">
        The Payment microservice exposes{' '}
        <code className="text-indigo-800 bg-indigo-100/70 px-1 py-0.5 rounded font-mono text-[11px]">
          GET /api/v1/payments/{'{id}'}
        </code>{' '}
        for single payment retrieval, but does not provide a collection search or pagination API. The UI tracks payments created in your session and allows direct UUID queries below.
      </Alert>

      {refreshMessage && (
        <Alert variant="success" title="Sync Completed">
          {refreshMessage}
        </Alert>
      )}

      {/* Direct UUID Lookup Tool */}
      <div className="p-4 bg-white rounded-xl border border-slate-200/80 shadow-xs space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-600">
          <Search className="w-4 h-4 text-indigo-600" />
          <span>Lookup Payment by UUID from Gateway</span>
        </div>
        <form onSubmit={handleDirectLookup} className="flex flex-col sm:flex-row gap-2">
          <div className="flex-1">
            <Input
              placeholder="Paste exact Payment UUID to query backend (e.g. 9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d)"
              value={lookupUuid}
              onChange={(e) => setLookupUuid(e.target.value)}
              error={lookupError || undefined}
            />
          </div>
          <Button
            type="submit"
            variant="secondary"
            isLoading={lookupLoading}
            leftIcon={<Search className="w-3.5 h-3.5" />}
            className="shrink-0 self-start"
          >
            Query Microservice
          </Button>
        </form>
      </div>

      {/* Filter and Search Controls */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex-1 max-w-sm">
          <Input
            placeholder="Search by UUID, description, currency..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            leftElement={<Search className="w-4 h-4" />}
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
          {/* Status Filter */}
          <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium">
            <Filter className="w-3.5 h-3.5" />
            <span>Status:</span>
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="text-xs font-medium bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="ALL">All Statuses</option>
            <option value="PENDING">Pending</option>
            <option value="PROCESSING">Processing</option>
            <option value="SUCCESS">Success</option>
            <option value="FAILED">Failed</option>
          </select>

          {/* Sort Field */}
          <select
            value={sortField}
            onChange={(e) => setSortField(e.target.value as 'createdAt' | 'amount')}
            className="text-xs font-medium bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="createdAt">Sort: Date</option>
            <option value="amount">Sort: Amount</option>
          </select>

          {/* Sort Order */}
          <button
            onClick={() => setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')}
            className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 transition-colors"
            title="Toggle sort direction"
          >
            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
            <span>{sortOrder === 'desc' ? 'Newest First' : 'Oldest First'}</span>
          </button>
        </div>
      </div>

      {/* Transactions Table */}
      {filteredPayments.length === 0 ? (
        <EmptyState
          title={payments.length === 0 ? 'No payments recorded' : 'No matching payments found'}
          description={
            payments.length === 0
              ? 'Submit a payment to execute the Transactional Outbox pattern and initiate fraud evaluation.'
              : 'Try adjusting your search terms or status filter.'
          }
          icon={<CreditCard className="w-8 h-8 text-slate-400" />}
          action={
            payments.length === 0 ? (
              <Link to="/payments/new">
                <Button variant="primary" size="sm" leftIcon={<Plus className="w-3.5 h-3.5" />}>
                  Create First Payment
                </Button>
              </Link>
            ) : undefined
          }
        />
      ) : (
        <TableContainer>
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Payment ID</TableHeaderCell>
                <TableHeaderCell>Amount</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell>Description</TableHeaderCell>
                <TableHeaderCell>Created At</TableHeaderCell>
                <TableHeaderCell className="text-right">Actions</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredPayments.map((payment) => {
                const statusConfig = getPaymentStatusConfig(payment.status as PaymentStatus)
                return (
                  <TableRow key={payment.paymentId}>
                    {/* Payment ID */}
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Link
                          to={`/payments/${payment.paymentId}`}
                          className="font-mono text-xs font-semibold text-indigo-600 hover:text-indigo-800 hover:underline"
                        >
                          {formatUuidShort(payment.paymentId, 6)}
                        </Link>
                      </div>
                    </TableCell>

                    {/* Amount */}
                    <TableCell>
                      <span className="font-semibold text-slate-900 font-mono">
                        {formatCurrency(payment.amount, payment.currency)}
                      </span>
                    </TableCell>

                    {/* Status */}
                    <TableCell>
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
                        size="sm"
                        dot
                      >
                        {statusConfig.label}
                      </Badge>
                    </TableCell>

                    {/* Description */}
                    <TableCell className="max-w-xs truncate text-slate-600 text-xs">
                      {payment.description || '—'}
                    </TableCell>

                    {/* Timestamp */}
                    <TableCell className="text-slate-500 text-xs font-mono">
                      {formatDate(payment.createdAt)}
                    </TableCell>

                    {/* Actions */}
                    <TableCell className="text-right">
                      <Link
                        to={`/payments/${payment.paymentId}`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-indigo-600 transition-colors"
                      >
                        <span>Details</span>
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </div>
  )
}

import { lazy, Suspense } from 'react'
import { createBrowserRouter, Navigate } from 'react-router-dom'
import { AppLayout } from '../components/layout/AppLayout'
import { ProtectedRoute } from '../features/auth/components/ProtectedRoute'
import { LoadingSpinner } from '../components/feedback/LoadingSpinner'

// Lazy load route pages for code splitting & fast initial bundle
const LoginPage = lazy(() =>
  import('../features/auth/pages/LoginPage').then((m) => ({ default: m.LoginPage }))
)
const DashboardPage = lazy(() =>
  import('../features/dashboard/pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
)
const PaymentsListPage = lazy(() =>
  import('../features/payments/pages/PaymentsListPage').then((m) => ({ default: m.PaymentsListPage }))
)
const CreatePaymentPage = lazy(() =>
  import('../features/payments/pages/CreatePaymentPage').then((m) => ({ default: m.CreatePaymentPage }))
)
const PaymentDetailPage = lazy(() =>
  import('../features/payments/pages/PaymentDetailPage').then((m) => ({ default: m.PaymentDetailPage }))
)
const ArchitecturePage = lazy(() =>
  import('../features/architecture/pages/ArchitecturePage').then((m) => ({ default: m.ArchitecturePage }))
)
const AccountPage = lazy(() =>
  import('../features/account/pages/AccountPage').then((m) => ({ default: m.AccountPage }))
)

export const router = createBrowserRouter([
  // Public Login Route
  {
    path: '/login',
    element: (
      <Suspense fallback={<LoadingSpinner fullPage message="Loading FinFlow authentication..." />}>
        <LoginPage />
      </Suspense>
    ),
  },

  // Authenticated Application Shell
  {
    path: '/',
    element: (
      <ProtectedRoute>
        <AppLayout />
      </ProtectedRoute>
    ),
    children: [
      {
        index: true,
        element: (
          <Suspense fallback={<LoadingSpinner message="Loading dashboard..." />}>
            <DashboardPage />
          </Suspense>
        ),
      },
      {
        path: 'payments',
        element: (
          <Suspense fallback={<LoadingSpinner message="Loading payments..." />}>
            <PaymentsListPage />
          </Suspense>
        ),
      },
      {
        path: 'payments/new',
        element: (
          <Suspense fallback={<LoadingSpinner message="Loading payment form..." />}>
            <CreatePaymentPage />
          </Suspense>
        ),
      },
      {
        path: 'payments/:paymentId',
        element: (
          <Suspense fallback={<LoadingSpinner message="Loading payment details..." />}>
            <PaymentDetailPage />
          </Suspense>
        ),
      },
      {
        path: 'architecture',
        element: (
          <Suspense fallback={<LoadingSpinner message="Loading architecture showcase..." />}>
            <ArchitecturePage />
          </Suspense>
        ),
      },
      {
        path: 'account',
        element: (
          <Suspense fallback={<LoadingSpinner message="Loading account..." />}>
            <AccountPage />
          </Suspense>
        ),
      },
    ],
  },

  // Catch-all
  {
    path: '*',
    element: <Navigate to="/" replace />,
  },
])

# FinFlow — Frontend Technical Design Document

## 1. Executive Summary

The FinFlow frontend is a production-grade Single-Page Application (SPA) designed to interface with the FinFlow microservices ecosystem via the Spring Cloud API Gateway. Built using **React 19**, **TypeScript**, **Vite 8**, **Tailwind CSS v4**, and **TanStack Query v5**, it provides sub-second initial load times, client-side route splitting, robust token-based authentication session management, form validation, and reactive UI updates.

---

## 2. Bootstrap and Rendering Lifecycle

The following section traces the exact 11-stage execution path from the moment the browser makes an initial request to `http://localhost:5173` through to continuous user interaction and data updates.

```mermaid
sequenceDiagram
    autonumber
    participant Browser as Web Browser
    participant HTML as index.html
    participant Main as src/main.tsx
    participant App as src/app/App.tsx
    participant Providers as src/app/providers.tsx
    participant Router as src/app/router.tsx
    participant Layout as src/components/layout/AppLayout.tsx
    participant Page as src/features/dashboard/pages/DashboardPage.tsx
    participant API as src/lib/api-client.ts

    Browser->>HTML: GET / (Initial HTTP request)
    HTML->>Main: Script load: /src/main.tsx
    Main->>Main: createRoot(document.getElementById('root')!)
    Main->>App: Render <StrictMode><App /></StrictMode>
    App->>Providers: Render <AppProviders>
    Note over Providers: ErrorBoundary → QueryClientProvider → AuthProvider
    Providers->>Providers: initializeApiTokensFromStorage() [Reads sessionStorage]
    Providers->>Router: <RouterProvider router={router} />
    Router->>Router: Match URL route (e.g. "/")
    Router->>Layout: Render <ProtectedRoute><AppLayout /></ProtectedRoute>
    Layout->>Layout: Render <Sidebar /> & <Navbar /> & <Outlet />
    Layout->>Page: Render <Suspense><DashboardPage /></Suspense>
    Page->>API: useQuery triggers paymentsApi.getPayment(...) or local store fetch
    API-->>Page: Return payment data
    Page->>Page: State update triggers virtual DOM diff & reconciliation
```

### Stage 1: HTML Entry Document
- **File**: [frontend/index.html](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/index.html)
- **Role**: Provides the root HTML skeleton. It contains a single container `div#root` where the React application mounts, imports the `Plus Jakarta Sans` and `JetBrains Mono` Google fonts, and executes `<script type="module" src="/src/main.tsx"></script>`.

### Stage 2: JavaScript/TypeScript Entry Point
- **File**: [frontend/src/main.tsx:1-11](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/main.tsx#L1-L11)
- **Role**: Imports global styles (`import './index.css'`) and the root application component (`import { App } from './app/App'`).

### Stage 3: React Root Creation
- **File**: [frontend/src/main.tsx:6](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/main.tsx#L6)
- **Code**: `createRoot(document.getElementById('root')!)`
- **Role**: Initializes the React 19 Concurrent Root on the DOM element with id `root`.

### Stage 4: Root Component Rendering
- **File**: [frontend/src/main.tsx:6-10](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/main.tsx#L6-L10)
- **Code**: `.render(<StrictMode><App /></StrictMode>)`
- **Role**: Mounts `<App />` under `<StrictMode>`. In development mode, `StrictMode` intentionally double-invokes component render cycles and effects to identify side effects and verify cleanup routines.

### Stage 5: Context Providers Initialization
- **Files**: [frontend/src/app/App.tsx:6-12](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/app/App.tsx#L6-L12), [frontend/src/app/providers.tsx:24-32](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/app/providers.tsx#L24-L32)
- **Provider Tree**:
  1. `<ErrorBoundary>`: Catches uncaught runtime rendering errors in child components.
  2. `<QueryClientProvider client={queryClient}>`: Provides TanStack React Query cache with a 2-minute default `staleTime`, exponential backoff query retries (disabling retries on 401/404), and `mutations.retry: false` to prevent duplicate payment submissions.
  3. `<AuthProvider>`: Synchronously executes `initializeApiTokensFromStorage()` from [frontend/src/lib/api-client.ts](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/lib/api-client.ts#L45-L64) to read `finflow_access_token`, `finflow_refresh_token`, and `finflow_user_id` from `sessionStorage`. Decodes token claims via [frontend/src/lib/jwt.ts](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/lib/jwt.ts#L10-L24) and establishes authentication state before first render.

### Stage 6: Router Initialization
- **File**: [frontend/src/app/router.tsx:30-106](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/app/router.tsx#L30-L106)
- **Code**: `createBrowserRouter([...])`
- **Role**: Configures the HTML5 History API router using route definitions. Configures code-splitting via `React.lazy()` for all seven top-level views: `LoginPage`, `DashboardPage`, `PaymentsListPage`, `CreatePaymentPage`, `PaymentDetailPage`, `ArchitecturePage`, and `AccountPage`.

### Stage 7: Route Matching
- **File**: [frontend/src/app/router.tsx:41-99](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/app/router.tsx#L41-L99)
- **Mechanism**: The router evaluates `window.location.pathname`. If the user accesses `/`, it matches the authenticated root layout route (`path: '/'`), which contains child routes. If unauthenticated, `<ProtectedRoute>` redirects to `/login`.

### Stage 8: Layout Rendering
- **Files**: [frontend/src/features/auth/components/ProtectedRoute.tsx](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/features/auth/components/ProtectedRoute.tsx), [frontend/src/components/layout/AppLayout.tsx](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/components/layout/AppLayout.tsx)
- **Mechanism**:
  - `<ProtectedRoute>` inspects `isAuthenticated` from `useAuth()`. If false, renders `<Navigate to="/login" replace />`. If true, renders children.
  - `<AppLayout>` renders the responsive shell: fixed `<Sidebar />` on the left, top sticky `<Navbar />` with user email, and `<main className="flex-1 p-6"><Outlet /></main>`.

### Stage 9: Page/Component Rendering
- **Files**: [frontend/src/app/router.tsx:50-57](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/app/router.tsx#L50-L57)
- **Mechanism**: The `<Outlet />` renders the matched child route wrapped in `<Suspense fallback={<LoadingSpinner />} />`. If chunk `DashboardPage.js` has not yet downloaded, the browser displays `LoadingSpinner`; once resolved, `DashboardPage` mounts.

### Stage 10: Data Fetching
- **Files**: [frontend/src/features/dashboard/pages/DashboardPage.tsx](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/features/dashboard/pages/DashboardPage.tsx), [frontend/src/features/payments/storage/payment-store.ts](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/features/payments/storage/payment-store.ts)
- **Mechanism**: `useQuery` or `useEffect` executes data fetch routines. In `DashboardPage`, it retrieves tracked payments from `getTrackedPayments(user?.userId)` and initiates a refresh of the top payments via `paymentsApi.getPayment({ paymentId, userId })`.

### Stage 11: State Updates and Rerendering
- **Mechanism**: When network promises resolve or user actions occur (e.g., clicking a button or changing a filter):
  1. React schedules a state update (`setState` or TanStack Query cache invalidation).
  2. The component function runs again, generating a new Virtual DOM tree.
  3. React's fiber reconciler diffs the new tree against the current fiber nodes.
  4. Only changed DOM nodes are mutated in the browser DOM (commit phase).
  5. Post-render effects (`useEffect`) execute if their dependency array values changed.

---

## 3. Complete Source-File Inventory

| File Path | Exported Symbols | Responsibility | Called / Imported By | Calls / Imports |
|---|---|---|---|---|
| `frontend/index.html` | None (HTML Entry) | Application entry document; loads fonts and `main.tsx` | Browser | `/src/main.tsx` |
| `frontend/src/main.tsx` | None (Script) | Initializes React root and mounts `<App />` under `<StrictMode>` | `index.html` | `createRoot`, `./index.css`, `./app/App` |
| `frontend/src/index.css` | None (CSS) | Configures Tailwind CSS v4 directives, custom font definitions, scrollbar styles | `main.tsx` | `@import "tailwindcss"` |
| `frontend/src/App.tsx` | `default App` | **Dead Code**: Default Vite starter boilerplate. Not imported anywhere. | None (**Dead Code**) | `assets/hero.png`, `assets/react.svg`, `assets/vite.svg`, `./App.css` |
| `frontend/src/app/App.tsx` | `App`, `default App` | Root component; wraps `<RouterProvider>` in `<AppProviders>` | `main.tsx` | `RouterProvider`, `./router`, `./providers` |
| `frontend/src/app/providers.tsx` | `AppProviders` | Composes `ErrorBoundary`, TanStack `QueryClientProvider`, and `AuthProvider` | `src/app/App.tsx` | `QueryClient`, `QueryClientProvider`, `AuthProvider`, `ErrorBoundary` |
| `frontend/src/app/router.tsx` | `router` | Defines route definitions and code-split lazy page imports | `src/app/App.tsx` | `createBrowserRouter`, `Navigate`, `Suspense`, `AppLayout`, `ProtectedRoute`, `LoadingSpinner`, feature pages |
| `frontend/src/types/api.ts` | Types & Interfaces: `LoginRequest`, `LoginResponse`, `RegisterRequest`, `RegisterResponse`, `PaymentResponse`, `CreatePaymentRequest`, `ApiErrorResponse`, `PaymentStatus` | Canonical TypeScript data contracts matching Spring Boot backend DTOs | Used across all frontend API clients, hooks, components, and tests | None |
| `frontend/src/lib/api-client.ts` | `apiClient`, `setApiAuthTokens`, `initializeApiTokensFromStorage`, `registerAuthErrorCallback`, `ACCESS_TOKEN_KEY`, `REFRESH_TOKEN_KEY`, `SESSION_USER_ID_KEY` | Axios HTTP client configured with baseURL `http://localhost:8080`, 10s timeout, Bearer token injection, `User-Id` injection, and 401 callback interception | `src/features/auth/api/auth-api.ts`, `src/features/payments/api/payments-api.ts`, `auth-context.tsx` | `axios`, `./errors`, `./jwt` |
| `frontend/src/lib/jwt.ts` | `decodeJwt`, `isTokenExpired`, `extractUserIdFromToken`, `JwtPayload` | Utility for client-side Base64URL parsing and token expiration checking | `src/lib/api-client.ts`, `src/features/auth/context/auth-context.tsx` | None (Browser `atob`) |
| `frontend/src/lib/errors.ts` | `AppError`, `normalizeApiError` | Typed error class mapping Axios and backend `ApiErrorResponse` into uniform client errors | `src/lib/api-client.ts`, UI components | `axios`, `../types/api` |
| `frontend/src/lib/formatters.ts` | `formatCurrency`, `formatDateTime`, `formatRelativeTime`, `formatPaymentStatus`, `getStatusBadgeVariant`, `truncateId` | Localization and text-formatting utilities for currencies, dates, and badges | Feature pages and UI components | `../types/api` |
| `frontend/src/components/layout/AppLayout.tsx` | `AppLayout` | Structural application shell rendering sidebar, top navigation, and `<Outlet />` | `src/app/router.tsx` | `Outlet`, `Sidebar`, `Navbar` |
| `frontend/src/components/layout/Sidebar.tsx` | `Sidebar` | Fixed left navigation with active link highlighting, icons, and route navigation | `AppLayout.tsx` | `NavLink`, `useLocation`, `lucide-react` |
| `frontend/src/components/layout/Navbar.tsx` | `Navbar` | Sticky header with active route breadcrumb, session status indicator, user email, and logout button | `AppLayout.tsx` | `useAuth`, `useLocation`, `formatRelativeTime`, `lucide-react` |
| `frontend/src/components/layout/PageHeader.tsx` | `PageHeader` | Reusable header component rendering title, subtitle, and action buttons | Feature pages | None |
| `frontend/src/components/feedback/EmptyState.tsx` | `EmptyState` | Displays friendly empty status when lists or search results return zero items | `PaymentsListPage.tsx`, `DashboardPage.tsx` | `lucide-react`, `Button` |
| `frontend/src/components/feedback/ErrorBoundary.tsx` | `ErrorBoundary` | React class component catching rendering exceptions and displaying fallback recovery UI | `src/app/providers.tsx` | `Button`, `lucide-react` |
| `frontend/src/components/feedback/LoadingSpinner.tsx` | `LoadingSpinner` | Animated SVG loading indicator supporting inline or full-page overlay modes | `src/app/router.tsx`, feature pages | `lucide-react` |
| `frontend/src/components/ui/Alert.tsx` | `Alert` | Dismissible alert box with variants: info, success, warning, error | Feature pages, forms | `lucide-react`, `clsx`, `tailwind-merge` |
| `frontend/src/components/ui/Badge.tsx` | `Badge` | Inline status pill with color variants (success, warning, error, info, neutral) | `PaymentsListPage.tsx`, `PaymentDetailPage.tsx`, `DashboardPage.tsx` | `clsx`, `tailwind-merge` |
| `frontend/src/components/ui/Button.tsx` | `Button` | Accessible button with variants (primary, secondary, danger, ghost), sizes, and loading state | Used across all pages and forms | `lucide-react`, `clsx`, `tailwind-merge` |
| `frontend/src/components/ui/Card.tsx` | `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter` | Modern composable container component with card headers, dividers, and elevation | Used across all pages | `clsx`, `tailwind-merge` |
| `frontend/src/components/ui/Input.tsx` | `Input` | Styled input field supporting label, helper text, error messages, and forwardRef | Used across all forms | `clsx`, `tailwind-merge` |
| `frontend/src/components/ui/Skeleton.tsx` | `Skeleton` | Animated placeholder placeholder for loading states | `DashboardPage.tsx`, `PaymentsListPage.tsx` | `clsx`, `tailwind-merge` |
| `frontend/src/components/ui/Table.tsx` | `Table`, `TableHeader`, `TableBody`, `TableRow`, `TableHead`, `TableCell` | Clean styled table components for structured data presentation | `PaymentsListPage.tsx`, `DashboardPage.tsx` | `clsx`, `tailwind-merge` |
| `frontend/src/features/auth/api/auth-api.ts` | `authApi` (`login`, `register`, `getMe`) | API service methods executing HTTP requests against `/api/v1/auth/**` | `auth-context.tsx`, `LoginPage.tsx` | `apiClient`, `../types/api` |
| `frontend/src/features/auth/context/auth-context.tsx` | `AuthContext`, `AuthProvider`, `useAuth`, `AuthUser`, `AuthContextType` | React context providing global authentication state, token storage, and login/register/logout methods | `src/app/providers.tsx`, `ProtectedRoute.tsx`, `Navbar.tsx`, pages | `apiClient`, `jwt.ts`, `authApi`, `../types/api` |
| `frontend/src/features/auth/context/use-auth.ts` | `useAuth` | Custom hook consuming `AuthContext` with validation guard ensuring provider existence | `Navbar.tsx`, `ProtectedRoute.tsx`, feature pages | `useContext`, `./auth-context` |
| `frontend/src/features/auth/components/ProtectedRoute.tsx` | `ProtectedRoute` | Route guard component redirecting unauthenticated users to `/login` | `src/app/router.tsx` | `useAuth`, `Navigate`, `useLocation` |
| `frontend/src/features/auth/pages/LoginPage.tsx` | `LoginPage` | Tabbed login and registration page with form validation, quick-demo buttons, and error alerts | `src/app/router.tsx` | `useAuth`, `useNavigate`, `react-hook-form`, `zod`, UI components |
| `frontend/src/features/dashboard/pages/DashboardPage.tsx` | `DashboardPage` | Executive financial overview featuring live KPIs, transaction charts, recent payments, and quick actions | `src/app/router.tsx` | `useAuth`, `paymentsApi`, `payment-store`, `recharts`, UI components |
| `frontend/src/features/payments/api/payments-api.ts` | `paymentsApi` (`createPayment`, `getPayment`) | API service methods executing HTTP requests against `/api/v1/payments/**` | Feature pages, hooks, tests | `apiClient`, `../types/api` |
| `frontend/src/features/payments/storage/payment-store.ts` | `getTrackedPayments`, `saveTrackedPayment`, `updateTrackedPaymentsBatch` | Client-side tracking store persisting payments per user in `sessionStorage` | Feature pages and hooks | `../types/api` |
| `frontend/src/features/payments/pages/PaymentsListPage.tsx` | `PaymentsListPage` | Payments table with status filtering, currency filtering, ID search, and live detail links | `src/app/router.tsx` | `useAuth`, `paymentsApi`, `payment-store`, UI components |
| `frontend/src/features/payments/pages/CreatePaymentPage.tsx` | `CreatePaymentPage` | Payment initiation form featuring auto-generated idempotency keys, quick presets, and live submission | `src/app/router.tsx` | `useAuth`, `useNavigate`, `paymentsApi`, `payment-store`, UI components |
| `frontend/src/features/payments/pages/PaymentDetailPage.tsx` | `PaymentDetailPage` | Deep inspection page displaying raw payment metadata, Redis cache status, and timeline | `src/app/router.tsx` | `useParams`, `useNavigate`, `paymentsApi`, `payment-store`, UI components |
| `frontend/src/features/architecture/pages/ArchitecturePage.tsx` | `ArchitecturePage` | Architectural interactive showcase explaining the 4 microservices, ports, databases, and message flows | `src/app/router.tsx` | UI components, `lucide-react` |
| `frontend/src/features/account/pages/AccountPage.tsx` | `AccountPage` | User profile page displaying user ID, email, active token payload, expiration timer, and session revocation | `src/app/router.tsx` | `useAuth`, `jwt.ts`, UI components |
| `frontend/src/test/setup.ts` | None (Test configuration) | Configures `@testing-library/jest-dom` matchers for Vitest | Vitest configuration (`vite.config.ts`) | `@testing-library/jest-dom` |
| `frontend/src/test/auth.test.tsx` | Test Suite: `Auth Flow Integration Tests` | Verifies login form validation, mock API interaction, token persistence, and error handling | `npm test` | Vitest, Testing Library, `auth-api` |
| `frontend/src/test/payments.test.tsx` | Test Suite: `Payments Flow Integration Tests` | Verifies payment submission, idempotency key inclusion, client store persistence, and validation | `npm test` | Vitest, Testing Library, `payments-api` |

---

## 4. Deep-Dive Component Architecture

### 4.1 Page Components

#### A. `LoginPage` ([frontend/src/features/auth/pages/LoginPage.tsx](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/features/auth/pages/LoginPage.tsx))
- **Why it exists**: Provides the entry point for authentication and registration.
- **Props**: None (`React.FC`).
- **Local State**:
  - `activeTab: 'login' | 'register'` (toggles between sign-in and sign-up forms).
  - `authError: string | null` (stores backend error messages or validation failures).
  - `isLoading: boolean` (disables form controls and displays loading spinners during network requests).
- **Hooks Used**:
  - `useAuth()`: Accesses `login()` and `registerUser()` from `AuthContext`.
  - `useNavigate()`: Redirects user to `/` upon successful authentication.
  - `useForm()`: Manages form state and validation via `@hookform/resolvers/zod`.
- **Validation**: Schema-based validation via Zod (`loginSchema` requires valid email format and password length $\ge 8$).
- **Quick Demo Feature**: Provides one-click pre-fill buttons for demo credentials to expedite testing during reviews.
- **Render States**: Error banner (`<Alert variant="error" />`), loading buttons (`<Button isLoading={true} />`), tabbed panels.

#### B. `DashboardPage` ([frontend/src/features/dashboard/pages/DashboardPage.tsx](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/features/dashboard/pages/DashboardPage.tsx))
- **Why it exists**: Serves as the authenticated homepage, aggregating account balance metrics, daily transaction volume, payment status distribution, and quick actions.
- **Props**: None (`React.FC`).
- **Local State & Query Management**:
  - Uses `useAuth()` to retrieve current `user.userId`.
  - Reads stored payments from `payment-store.ts` for the authenticated user.
  - Computes aggregated financial KPIs (Total Volume, Pending Transactions, Approved Transactions, Success Rate) via `useMemo`.
- **Components Rendered**:
  - Stat KPI cards (`Card`, `Badge`).
  - Interactive Recharts Area Chart (`ResponsiveContainer`, `AreaChart`, `Area`, `XAxis`, `YAxis`, `Tooltip`).
  - Recent Transactions table (`Table`, `Badge`, `Button`).
  - Quick simulation trigger buttons to test payment flows.

#### C. `CreatePaymentPage` ([frontend/src/features/payments/pages/CreatePaymentPage.tsx](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/features/payments/pages/CreatePaymentPage.tsx))
- **Why it exists**: Enables users to initiate new payments, demonstrating client-enforced idempotency key generation and payload validation.
- **Props**: None (`React.FC`).
- **Local State**:
  - `idempotencyKey: string` (initialized with a cryptographically generated UUID `crypto.randomUUID()`).
  - `isSubmitting: boolean` (prevents double submissions).
  - `submissionError: AppError | null` (displays normalized API errors).
- **Hooks Used**:
  - `useAuth()`: Supplies `user.userId`.
  - `useNavigate()`: Navigates to `/payments/:paymentId` upon successful response.
- **Execution Flow**:
  1. User fills in amount, currency, and optional description.
  2. Clicking "Submit Payment" invokes `paymentsApi.createPayment({ request, idempotencyKey, userId })`.
  3. The response is saved to `saveTrackedPayment(userId, response)` to update the client store.
  4. The router navigates to `/payments/${response.paymentId}`.

#### D. `PaymentDetailPage` ([frontend/src/features/payments/pages/PaymentDetailPage.tsx](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/features/payments/pages/PaymentDetailPage.tsx))
- **Why it exists**: Deeply inspects an individual transaction, querying the backend via `GET /api/v1/payments/{paymentId}` and displaying Redis cache hit/miss behavior and payment attributes.
- **Props**: None (`React.FC`).
- **Hooks Used**:
  - `useParams<{ paymentId: string }>()`: Extracts payment UUID from route URL.
  - `useQuery()`: TanStack Query hook executing `paymentsApi.getPayment({ paymentId, userId })`.
- **States Handled**:
  - **Loading**: Renders skeleton placeholders (`<Skeleton />`).
  - **Error**: Renders `<Alert variant="error">` with retry button.
  - **Success**: Renders transaction card, audit metadata, JSON payload viewer, and timeline steps.

---

## 5. Frontend Dependencies and Their Roles

| Dependency | Version in `package.json` | Direct / Transitive | Primary Problem Solved | Runtime Role | Why Chosen Over Alternatives |
|---|---|---|---|---|---|
| `react` | `^19.2.8` | Direct | Declarative UI rendering & state management | Virtual DOM reconciliation, concurrent rendering, hook lifecycle | Industry standard for component-driven UI architecture. |
| `react-dom` | `^19.2.8` | Direct | DOM bindings for React | Bridges React Virtual DOM with the browser DOM via `createRoot` | Required peer of `react`. |
| `react-router-dom` | `^7.18.4` | Direct | Single-page client-side routing | Matches URL paths, executes history push/replace, manages route loaders | The dominant routing framework for React; full support for v7 nested route configs and lazy loading. |
| `@tanstack/react-query` | `^5.104.1` | Direct | Async server-state management and caching | Handles caching, deduplication of concurrent requests, automatic refetching, and error retry policies | Eliminates manual `useEffect` data fetching boilerplate and race conditions. |
| `axios` | `^1.20.0` | Direct | HTTP client for REST communication | Dispatches XMLHttpRequest/Fetch calls, attaches interceptors for auth headers, transforms JSON | Provides request/response interceptors out of the box, unlike native `fetch`. |
| `tailwindcss` | `^4.3.3` | Direct | Utility-first CSS styling | Injects optimized CSS classes directly into markup | High performance, zero runtime overhead with the new v4 compiler. |
| `@tailwindcss/vite` | `^4.3.3` | Direct (Dev) | Vite plugin for Tailwind v4 integration | Lightning-fast JIT compilation during Vite dev and build | Direct Vite integration without needing PostCSS configuration. |
| `lucide-react` | `^1.55.0` | Direct | Consistent icon system | Renders SVG icons tree-shaken as React components | Clean, modern iconography tailored for fintech dashboards. |
| `recharts` | `^3.10.1` | Direct | Composable charting library | Renders interactive SVG financial charts in the dashboard | React-native SVG chart components; avoids bulky external canvas libraries like Chart.js. |
| `react-hook-form` | `^7.89.0` | Direct | Form state management | Uncontrolled form inputs with minimal rerenders | Extreme rendering performance by avoiding rerendering the entire form on every keystroke. |
| `zod` | `^3.25.76` | Direct | Schema validation | Validates form input and data types at runtime | Composable TypeScript-first validation schemas with static type inference. |
| `@hookform/resolvers` | `^5.9.1` | Direct | Bridges Zod with React Hook Form | Translates Zod validation errors into React Hook Form error states | Standard adapter for Zod integration. |
| `clsx` & `tailwind-merge` | `^2.1.1` / `^3.7.0` | Direct | Conditional CSS class merging | Merges conditional class names without Tailwind specificity conflicts | Prevents style clashes when composing reusable UI components. |
| `vite` | `^8.3.0` | Direct (Dev) | Fast frontend build tool and dev server | Provides instant Hot Module Replacement (HMR) and optimized Rollup production bundling | Sub-second dev startup and instant HMR compared to legacy Webpack. |
| `vitest` | `^4.1.11` | Direct (Dev) | Unit and integration test runner | Runs unit and component tests inside the same Vite pipeline | Fast execution, shares Vite config directly, compatible with Jest APIs. |
| `oxlint` | `^1.81.0` | Direct (Dev) | High-speed Rust-based linter | Static code analysis and error detection | 50-100x faster than legacy ESLint. |

---

## 6. Hooks and State Management Analysis

### 6.1 `useAuth` Custom Hook ([frontend/src/features/auth/context/use-auth.ts](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/features/auth/context/use-auth.ts))
- **Purpose**: Provides child components access to the global `AuthContextType`.
- **Implementation**:
  ```typescript
  export function useAuth(): AuthContextType {
    const context = useContext(AuthContext)
    if (!context) {
      throw new Error('useAuth must be used within an AuthProvider')
    }
    return context
  }
  ```
- **Lifecycle & Dependencies**: Depends strictly on `AuthContext`. Prevents runtime errors by throwing an informative exception if invoked outside an `<AuthProvider>`.

### 6.2 `useCallback` Usage in Session Management
- **File**: [frontend/src/features/auth/context/auth-context.tsx:64-75](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/features/auth/context/auth-context.tsx#L64-L75)
- **Code**:
  ```typescript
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
  ```
- **Rationale**: Memoizes the `clearSession` function with an empty dependency array `[]`. This ensures its reference remains stable across renders, preventing infinite re-registration loops when passed into `useEffect` for the 401 callback listener ([frontend/src/features/auth/context/auth-context.tsx:78-82](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/features/auth/context/auth-context.tsx#L78-L82)).

### 6.3 Concurrency, Stale Data, and Race Condition Mitigation

| Challenge | How It Is Handled in the Code | Limitation / Unresolved Risk |
|---|---|---|
| **Duplicate Payment Submissions** | 1. `CreatePaymentPage` disables the submit button while `isSubmitting` is true.<br>2. TanStack Query `defaultOptions.mutations.retry: false` ([providers.tsx:19](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/app/providers.tsx#L19)) prevents automatic HTTP retry on network drop.<br>3. An `Idempotency-Key` header with a unique UUID is transmitted with every POST. | If the user opens multiple tabs or manually alters local storage, concurrent requests could theoretically share an idempotency key if generated client-side carelessly; however, FinFlow generates a fresh UUID per form load. |
| **Stale Data** | 1. Queries configure a 2-minute `staleTime` ([providers.tsx:9](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/app/providers.tsx#L9)).<br>2. `payment-store.ts` updates `sessionStorage` immediately upon payment creation response. | Backend updates caused by asynchronous events (e.g., Fraud Service evaluating a payment) are not pushed via WebSockets or SSE. The UI requires a manual page refresh to see status changes. |
| **Race Conditions in Auth State** | `AuthProvider` initializes session synchronously during initial state declaration ([auth-context.tsx:39-62](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/features/auth/context/auth-context.tsx#L39-L62)), avoiding the flash of unauthenticated content (FOUC). | If the token expires during an active user interaction, the request interceptor still sends the expired token; the server responds with 401, which then triggers the 401 callback to clear the session. |
| **Missing Backend List Endpoint** | Mitigated by client-side tracking store (`payment-store.ts`), which caches all user-created or queried payments in `sessionStorage` under `finflow_user_payments_{userId}`. | If the user logs in from a different browser or device, their payment history will be empty until the backend implements a `GET /api/v1/payments` endpoint. |

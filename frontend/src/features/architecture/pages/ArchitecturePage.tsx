import React, { useState } from 'react'
import {
  Bell,
  Server,
  Database,
  Radio,
  Cpu,
  ShieldCheck,
  CheckCircle2,
  GitBranch,
  Box,
  Zap,
  Info,
} from 'lucide-react'
import { PageHeader } from '../../../components/layout/PageHeader'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../../../components/ui/Card'
import { Badge } from '../../../components/ui/Badge'

export const ArchitecturePage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'diagram' | 'patterns' | 'infra' | 'interview'>('diagram')

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <PageHeader
        title="Architecture & Engineering Showcase"
        description="Comprehensive technical deep dive into FinFlow's microservices, event-driven pipelines, database ownership, and infrastructure."
        badge={<Badge variant="info">Senior Engineering Portfolio</Badge>}
        actions={
          <div className="flex gap-2">
            <span className="text-xs font-mono text-slate-500 bg-white px-3 py-1.5 rounded-lg border border-slate-200">
              Spring Boot 3.5.16 • Java 21 • Vite React
            </span>
          </div>
        }
      />

      {/* Navigation Tabs */}
      <div className="flex border-b border-slate-200 gap-2 overflow-x-auto">
        <button
          onClick={() => setActiveTab('diagram')}
          className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
            activeTab === 'diagram'
              ? 'border-indigo-600 text-indigo-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Microservices Topology
        </button>
        <button
          onClick={() => setActiveTab('patterns')}
          className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
            activeTab === 'patterns'
              ? 'border-indigo-600 text-indigo-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Outbox & Inbox Patterns
        </button>
        <button
          onClick={() => setActiveTab('infra')}
          className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
            activeTab === 'infra'
              ? 'border-indigo-600 text-indigo-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Docker, K8s & CI/CD
        </button>
        <button
          onClick={() => setActiveTab('interview')}
          className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
            activeTab === 'interview'
              ? 'border-indigo-600 text-indigo-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Interview Talking Points
        </button>
      </div>

      {/* TAB 1: TOPOLOGY DIAGRAM */}
      {activeTab === 'diagram' && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <CardTitle>Distributed Microservices Architecture</CardTitle>
                  <CardDescription>
                    Communication flows derived directly from repository modules and Docker Compose configurations
                  </CardDescription>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <span className="flex items-center gap-1.5 text-indigo-700">
                    <span className="w-2.5 h-2.5 rounded-full bg-indigo-600" /> Synchronous REST
                  </span>
                  <span className="flex items-center gap-1.5 text-amber-700">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Asynchronous Kafka
                  </span>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-6">
              {/* Architecture Blueprint Grid */}
              <div className="space-y-6">
                {/* Layer 1: Client */}
                <div className="flex justify-center">
                  <div className="p-4 rounded-xl bg-slate-900 text-white w-full max-w-md text-center shadow-md border border-slate-800">
                    <div className="flex items-center justify-center gap-2 font-bold text-sm">
                      <span className="w-2 h-2 rounded-full bg-indigo-400" />
                      <span>React TypeScript Client (Vite :5173)</span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      Centralized Axios API client • Session JWT Auth • Form validation with Zod
                    </p>
                  </div>
                </div>

                {/* Down Arrow */}
                <div className="flex justify-center">
                  <div className="flex flex-col items-center">
                    <span className="text-[10px] font-mono text-indigo-600 font-semibold bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
                      HTTP REST + CORS (Bearer Token & User-Id)
                    </span>
                    <div className="w-0.5 h-6 bg-indigo-300" />
                  </div>
                </div>

                {/* Layer 2: API Gateway */}
                <div className="flex justify-center">
                  <div className="p-4 rounded-xl bg-indigo-900 text-white w-full max-w-lg text-center shadow-lg border border-indigo-700">
                    <div className="flex items-center justify-center gap-2 font-bold text-sm">
                      <Server className="w-4 h-4 text-indigo-300" />
                      <span>API Gateway (Spring Cloud Gateway :8080)</span>
                    </div>
                    <p className="text-xs text-indigo-200 mt-1">
                      WebFlux Reactive Reverse Proxy • Global CORS • Path Routing
                    </p>
                    <div className="mt-2 pt-2 border-t border-indigo-800/80 text-[11px] font-mono text-indigo-300 flex justify-around">
                      <span>/api/v1/auth/** &rarr; :8083</span>
                      <span>/api/v1/payments/** &rarr; :8081</span>
                    </div>
                  </div>
                </div>

                {/* Down Splits */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-4xl mx-auto pt-2">
                  {/* Left Column: Auth Service */}
                  <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm text-slate-900 flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-emerald-600" />
                        Auth Service (:8083)
                      </span>
                      <Badge variant="success">Spring Boot Web</Badge>
                    </div>
                    <p className="text-xs text-slate-600">
                      Issue HMAC-SHA256 JWTs (15 min expiry) • BCrypt password hashing • Login lockouts after repeated failures.
                    </p>
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-mono text-slate-700">
                      <div>POST /api/v1/auth/login</div>
                      <div>POST /api/v1/auth/register</div>
                      <div>GET /api/v1/auth/me</div>
                    </div>
                    <div className="pt-2 border-t border-slate-100 flex items-center gap-2 text-xs text-slate-500">
                      <Database className="w-3.5 h-3.5 text-slate-400" />
                      <span>Owns: <strong className="text-slate-700 font-mono">auth_db</strong> (:5432) via Liquibase</span>
                    </div>
                  </div>

                  {/* Right Column: Payment Service */}
                  <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm text-slate-900 flex items-center gap-2">
                        <Zap className="w-4 h-4 text-indigo-600" />
                        Payment Service (:8081)
                      </span>
                      <Badge variant="info">Spring Boot Web</Badge>
                    </div>
                    <p className="text-xs text-slate-600">
                      Idempotent payment creation • Redis 10m caching • Atomically stores transactional Outbox event.
                    </p>
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-mono text-slate-700">
                      <div>POST /api/v1/payments (Headers: User-Id, Idempotency-Key)</div>
                      <div>GET /api/v1/payments/{'{id}'} (Redis Cache & Fallback)</div>
                    </div>
                    <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-3 text-xs text-slate-500">
                      <span className="flex items-center gap-1">
                        <Database className="w-3.5 h-3.5 text-slate-400" />
                        <strong className="text-slate-700 font-mono">payment_db</strong> (:5433)
                      </span>
                      <span className="flex items-center gap-1">
                        <Zap className="w-3.5 h-3.5 text-amber-500" />
                        <strong className="text-slate-700 font-mono">Redis 7</strong> (:6379)
                      </span>
                    </div>
                  </div>
                </div>

                {/* Async Message Broker Layer */}
                <div className="max-w-4xl mx-auto pt-2">
                  <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-300 text-amber-950 flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-amber-500 text-white rounded-lg">
                        <Radio className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="font-bold text-sm">Apache Kafka (:9092)</h4>
                        <p className="text-xs text-amber-800">
                          Topic: <code className="font-mono font-semibold">payment-events</code> (3 partitions) &bull; Key: <code className="font-mono font-semibold">paymentId</code>
                        </p>
                      </div>
                    </div>
                    <div className="text-right text-xs text-amber-900 font-mono shrink-0">
                      Fed by OutboxPublisher (every 5s)
                    </div>
                  </div>
                </div>

                {/* Consumer Layer: Fraud and Notification Services */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-4xl mx-auto">
                  <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm text-slate-900 flex items-center gap-2">
                        <Cpu className="w-4 h-4 text-rose-600" />
                        Fraud Service (:8082)
                      </span>
                      <Badge variant="warning">Kafka Consumer</Badge>
                    </div>
                    <p className="text-xs text-slate-600">
                      Consumes <code className="font-mono">payment-events</code> in its own group &bull; Uses <strong>Inbox Pattern</strong> to skip duplicate deliveries &bull; Evaluates rule thresholds.
                    </p>
                    <div className="pt-2 border-t border-slate-100 flex items-center gap-2 text-xs text-slate-500">
                      <Database className="w-3.5 h-3.5 text-slate-400" />
                      <span>Owns: <strong className="text-slate-700 font-mono">fraud_db</strong> (:5434) with <code className="font-mono">inbox_event</code> &amp; <code className="font-mono">fraud_result</code></span>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm text-slate-900 flex items-center gap-2">
                        <Bell className="w-4 h-4 text-indigo-600" />
                        Notification Service (:8084)
                      </span>
                      <Badge variant="warning">Kafka Consumer</Badge>
                    </div>
                    <p className="text-xs text-slate-600">
                      Consumes <code className="font-mono">payment-events</code> in its own group &bull; Stores one notification per payment &bull; No email, SMS or push delivery yet.
                    </p>
                    <div className="pt-2 border-t border-slate-100 flex items-center gap-2 text-xs text-slate-500">
                      <Database className="w-3.5 h-3.5 text-slate-400" />
                      <span>Owns: <strong className="text-slate-700 font-mono">notification_db</strong> (:5435) with <code className="font-mono">processed_events</code> &amp; <code className="font-mono">notifications</code></span>
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 2: OUTBOX & INBOX PATTERNS */}
      {activeTab === 'patterns' && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Dual-Write Problem & Transactional Outbox Pattern</CardTitle>
              <CardDescription>
                How FinFlow prevents inconsistent state between PostgreSQL and Kafka
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* The Problem */}
                <div className="p-5 rounded-xl bg-rose-50/70 border border-rose-200 text-xs space-y-3">
                  <h4 className="font-bold text-rose-900 text-sm flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-rose-600" />
                    The Dual-Write Dilemma in Microservices
                  </h4>
                  <p className="text-rose-800 leading-relaxed">
                    When a payment arrives, two operations must happen:
                  </p>
                  <ol className="list-decimal list-inside space-y-1 text-rose-800">
                    <li>Save the payment record to PostgreSQL <code className="font-mono">payment_db</code>.</li>
                    <li>Publish an event to Kafka for the downstream services.</li>
                  </ol>
                  <p className="text-rose-800 leading-relaxed">
                    If you write to the database and then call <code className="font-mono">kafkaTemplate.send()</code>, the Kafka call can fail or timeout due to a network glitch. The database transaction committed, but the event was lost forever! Conversely, if you publish to Kafka first, the database commit could fail, causing the fraud service to evaluate a payment that doesn't exist.
                  </p>
                </div>

                {/* The Solution */}
                <div className="p-5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs space-y-3">
                  <h4 className="font-bold text-emerald-900 text-sm flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    FinFlow's Transactional Outbox Solution
                  </h4>
                  <p className="text-emerald-800 leading-relaxed">
                    FinFlow solves this atomically within a single database transaction in{' '}
                    <strong className="text-emerald-950 font-mono">PaymentService.java</strong>:
                  </p>
                  <ol className="list-decimal list-inside space-y-1 text-emerald-800">
                    <li>Saves the <code className="font-mono">Payment</code> entity (status: <code className="font-mono">PENDING</code>).</li>
                    <li>Saves an <code className="font-mono">OutboxEvent</code> row into the same PostgreSQL database transaction.</li>
                    <li>The local database transaction commits ACID guarantees.</li>
                    <li>A background poller (<code className="font-mono">OutboxPublisher.java</code>) polls pending events every 5s and publishes them to Kafka.</li>
                  </ol>
                </div>
              </div>

              {/* Inbox Pattern */}
              <div className="p-5 rounded-xl bg-slate-900 text-slate-200 text-xs space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-slate-100 text-sm flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-indigo-400" />
                    Fraud Service Inbox Pattern & Idempotent Consumer
                  </h4>
                  <Badge variant="info">fraud-service/service/InboxService.java</Badge>
                </div>
                <p className="text-slate-400 leading-relaxed">
                  Offsets are committed only after processing, so delivery is at-least-once and a restart can deliver the same event again. To guarantee idempotent processing, <strong className="text-slate-200">PaymentScreeningService</strong> runs these steps in one transaction, starting with <strong className="text-slate-200">InboxService.createInboxEvent()</strong>:
                </p>
                <div className="p-3 rounded-lg bg-slate-950 font-mono text-[11px] text-emerald-400 space-y-1">
                  <div>1. INSERT into `inbox_event` ON CONFLICT (event_id) DO NOTHING</div>
                  <div>2. If no row was inserted &rarr; return false (skips duplicate execution)</div>
                  <div>3. If new &rarr; status RECEIVED, mark PROCESSING, evaluate fraud, mark COMPLETED</div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 3: INFRASTRUCTURE & CI/CD */}
      {activeTab === 'infra' && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Containerization, Kubernetes & GitHub Actions CI/CD</CardTitle>
              <CardDescription>
                Verified deployment configurations located in <span className="font-mono">docker/</span> and <span className="font-mono">.github/workflows/ci.yml</span>
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Docker Compose */}
                <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-2 text-xs">
                  <div className="flex items-center gap-2 font-bold text-slate-900">
                    <Box className="w-4 h-4 text-indigo-600" />
                    <span>Docker Compose</span>
                  </div>
                  <p className="text-slate-500 text-[11px]">
                    Coordinates 9 containers: Kafka, Redis 7, 4 PostgreSQL 17 databases (<code className="font-mono">auth_db</code>, <code className="font-mono">payment_db</code>, <code className="font-mono">fraud_db</code>, <code className="font-mono">notification_db</code>), and the Payment, Fraud and Notification services.
                  </p>
                  <div className="pt-2 border-t border-slate-100 font-mono text-[10px] text-slate-600">
                    docker/docker-compose.yml
                  </div>
                </div>

                {/* Kubernetes Deployments */}
                <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-2 text-xs">
                  <div className="flex items-center gap-2 font-bold text-slate-900">
                    <Server className="w-4 h-4 text-emerald-600" />
                    <span>Kubernetes Manifests</span>
                  </div>
                  <p className="text-slate-500 text-[11px]">
                    Development manifests for PostgreSQL, Redis, Kafka, Payment Service, and Fraud Service.
                  </p>
                  <div className="pt-2 border-t border-slate-100 font-mono text-[10px] text-slate-600">
                    docker/payment-service-deployment.yaml
                  </div>
                </div>

                {/* GitHub Actions */}
                <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-2 text-xs">
                  <div className="flex items-center gap-2 font-bold text-slate-900">
                    <GitBranch className="w-4 h-4 text-indigo-600" />
                    <span>GitHub Actions CI Pipeline</span>
                  </div>
                  <p className="text-slate-500 text-[11px]">
                    Spins up service containers on Ubuntu, runs <code className="font-mono">mvn clean verify</code>, and builds &amp; pushes images to GitHub Container Registry (GHCR).
                  </p>
                  <div className="pt-2 border-t border-slate-100 font-mono text-[10px] text-slate-600">
                    .github/workflows/ci.yml
                  </div>
                </div>
              </div>

              {/* ADR Reference */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 flex items-start gap-3 text-xs">
                <Info className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <strong className="text-slate-800">Architectural Decision Record (ADR-001):</strong>
                  <p className="text-slate-600 leading-relaxed">
                    <em>"Each microservice owns its own database."</em> Auth Service owns <code className="font-mono text-[11px]">auth_db</code>, Payment Service owns <code className="font-mono text-[11px]">payment_db</code>, Fraud Service owns <code className="font-mono text-[11px]">fraud_db</code>, and Notification Service owns <code className="font-mono text-[11px]">notification_db</code>. No cross-service database querying is permitted; cross-service communication occurs strictly via REST through the API Gateway or asynchronously through Kafka.
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 4: INTERVIEW TALKING POINTS */}
      {activeTab === 'interview' && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Technical Interview Discussion Topics & Answers</CardTitle>
              <CardDescription>
                Detailed talking points tied directly to files and implementation choices in this repository
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Question 1 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-2 text-xs">
                <h4 className="font-bold text-slate-900 text-sm">
                  1. Why communicate through an API Gateway rather than directly with microservices?
                </h4>
                <p className="text-slate-600 leading-relaxed">
                  <strong>Answer:</strong> The API Gateway (<code className="font-mono text-indigo-700">services/api-gateway</code>) acts as a single reverse proxy entry point for clients. It abstracts internal network topology and ports (:8081, :8082, :8083), centralizes Cross-Origin Resource Sharing (CORS), enables unified rate limiting and security headers, and shields downstream internal microservices from direct public Internet exposure.
                </p>
              </div>

              {/* Question 2 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-2 text-xs">
                <h4 className="font-bold text-slate-900 text-sm">
                  2. Why is Idempotency essential for payment creation, and how is it implemented?
                </h4>
                <p className="text-slate-600 leading-relaxed">
                  <strong>Answer:</strong> In distributed financial systems, network timeouts can cause a client to retry a request that the server actually processed. FinFlow requires an <code className="font-mono text-indigo-700">Idempotency-Key</code> header on <code className="font-mono">POST /api/v1/payments</code>. In <code className="font-mono">PaymentService.createPayment()</code>, it first queries <code className="font-mono">paymentRepository.findByUserIdAndIdempotencyKey()</code>. If a match exists, it immediately returns the original response. Database-level unique constraint <code className="font-mono">uk_payment_user_idempotency</code> guarantees race-condition protection.
                </p>
              </div>

              {/* Question 3 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-2 text-xs">
                <h4 className="font-bold text-slate-900 text-sm">
                  3. Why use Kafka instead of synchronous REST for fraud evaluation?
                </h4>
                <p className="text-slate-600 leading-relaxed">
                  <strong>Answer:</strong> Synchronous REST couples payment latency and availability to the fraud service. If the fraud service experiences high load or downtime, synchronous payment creation would either fail or block the customer for seconds. By using Kafka with the Transactional Outbox pattern, payment creation returns immediately in milliseconds, while fraud scoring processes asynchronously without blocking payment ingestion.
                </p>
              </div>

              {/* Question 4 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-2 text-xs">
                <h4 className="font-bold text-slate-900 text-sm">
                  4. How does Redis caching work in PaymentService?
                </h4>
                <p className="text-slate-600 leading-relaxed">
                  <strong>Answer:</strong> In <code className="font-mono">PaymentService.getPayment()</code>, Redis is checked first using cache key <code className="font-mono">payment:{'{userId}'}:{'{paymentId}'}</code>. Cache hits bypass PostgreSQL completely. Cache misses query PostgreSQL, populate Redis with a 10-minute TTL, and return the DTO.
                </p>
              </div>

              {/* Question 5 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-2 text-xs">
                <h4 className="font-bold text-slate-900 text-sm">
                  5. Why are DTOs and strict TypeScript types critical across frontend and backend?
                </h4>
                <p className="text-slate-600 leading-relaxed">
                  <strong>Answer:</strong> Strong typing creates an unyielding contract boundary. Java records (<code className="font-mono">CreatePaymentRequest</code>, <code className="font-mono">PaymentResponse</code>) enforce backend constraints with Jakarta Validation. TypeScript types in <code className="font-mono">types/api.ts</code> mirror these contracts exactly, catching field mismatches and invalid payload construction at build time before deployment.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}

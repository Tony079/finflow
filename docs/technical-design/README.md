# FinFlow — Technical Design Document Suite

Welcome to the comprehensive, code-level Technical Design Document (TDD) suite for **FinFlow**. This documentation reverse-engineers the complete FinFlow monorepo across the React 19 frontend and Java 21 / Spring Boot 3.5.16 microservices ecosystem.

Every document is strictly grounded in the repository source code, citing exact filenames, relative paths, line numbers, and architectural patterns.

---

## Document Index & Reading Guide

| Document | Title | Core Focus & Contents |
|---|---|---|
| [00-project-overview.md](file:///Users/tataji/Projects/FinFlow/FinFlow/docs/technical-design/00-project-overview.md) | **Project Overview & System Architecture** | High-level system overview, business capabilities, service catalog, ports, Mermaid component & deployment diagrams, and feature implementation status matrix. |
| [01-frontend-technical-design.md](file:///Users/tataji/Projects/FinFlow/FinFlow/docs/technical-design/01-frontend-technical-design.md) | **Frontend Technical Design** | 11-step bootstrap lifecycle, complete 44-file inventory, component architecture, dependency roles, and hooks/state management analysis. |
| [02-api-integration-and-request-lifecycle.md](file:///Users/tataji/Projects/FinFlow/FinFlow/docs/technical-design/02-api-integration-and-request-lifecycle.md) | **API Integration & Request Lifecycle** | End-to-end request tracing (Browser $\to$ Gateway $\to$ Microservice $\to$ DB/Cache), detailed sequence diagrams, and exhaustive HTTP endpoint contracts. |
| [03-backend-technical-design.md](file:///Users/tataji/Projects/FinFlow/FinFlow/docs/technical-design/03-backend-technical-design.md) | **Backend Technical Design** | Module-by-module class breakdown for API Gateway, Auth Service, Payment Service, and Fraud Service with methods, annotations, transactions, and DI. |
| [04-security-design.md](file:///Users/tataji/Projects/FinFlow/FinFlow/docs/technical-design/04-security-design.md) | **Authentication & Security Architecture** | Password hashing, JWT creation/verification, session rotation, answers to 7 core security questions, header spoofing risks, and production remediation. |
| [05-event-driven-processing.md](file:///Users/tataji/Projects/FinFlow/FinFlow/docs/technical-design/05-event-driven-processing.md) | **Asynchronous Messaging & Distributed Processing** | RabbitMQ topology, Transactional Outbox pattern, Idempotent Inbox pattern, failure scenarios, consumer crash analysis, and redelivery behavior. |
| [06-data-model-and-transactions.md](file:///Users/tataji/Projects/FinFlow/FinFlow/docs/technical-design/06-data-model-and-transactions.md) | **Database Models & Transaction Boundaries** | Schema designs for `auth_db`, `payment_db`, and `fraud_db`, Liquibase changeSet history, Mermaid ER diagrams, and entity persistence lifecycles. |
| [07-deployment-and-cicd.md](file:///Users/tataji/Projects/FinFlow/FinFlow/docs/technical-design/07-deployment-and-cicd.md) | **Deployment, Infrastructure & CI/CD** | Multi-stage Dockerfiles, Docker Compose local setup, Kubernetes Deployments/ConfigMaps/Secrets, and GitHub Actions CI workflow to GHCR. |
| [08-code-call-graph.md](file:///Users/tataji/Projects/FinFlow/FinFlow/docs/technical-design/08-code-call-graph.md) | **Class and Method Call Graph** | Method-level call graphs with line-by-line trace tables across all major workflows (Login, Payment Creation, Payment Retrieval, Event Relaying). |
| [09-interview-study-guide.md](file:///Users/tataji/Projects/FinFlow/FinFlow/docs/technical-design/09-interview-study-guide.md) | **Senior Full-Stack & Architecture Interview Guide** | High-yield Q&A tailored for engineers with ~3 years backend experience building full-stack mastery, featuring practical scenarios and trade-off analyses. |

---

## Quick Navigation by Keyword

- **Idempotency Key & Unique Constraints**: [02-api-integration-and-request-lifecycle.md](file:///Users/tataji/Projects/FinFlow/FinFlow/docs/technical-design/02-api-integration-and-request-lifecycle.md#L97) and [06-data-model-and-transactions.md](file:///Users/tataji/Projects/FinFlow/FinFlow/docs/technical-design/06-data-model-and-transactions.md#L73).
- **Transactional Outbox Pattern**: [05-event-driven-processing.md](file:///Users/tataji/Projects/FinFlow/FinFlow/docs/technical-design/05-event-driven-processing.md#L30) and [03-backend-technical-design.md](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/messaging/OutboxPublisher.java).
- **Idempotent Inbox Pattern**: [05-event-driven-processing.md](file:///Users/tataji/Projects/FinFlow/FinFlow/docs/technical-design/05-event-driven-processing.md#L65) and [06-data-model-and-transactions.md](file:///Users/tataji/Projects/FinFlow/FinFlow/docs/technical-design/06-data-model-and-transactions.md#L125).
- **Redis Read-Through Caching**: [02-api-integration-and-request-lifecycle.md](file:///Users/tataji/Projects/FinFlow/FinFlow/docs/technical-design/02-api-integration-and-request-lifecycle.md#L150) and [09-interview-study-guide.md](file:///Users/tataji/Projects/FinFlow/FinFlow/docs/technical-design/09-interview-study-guide.md#L180).
- **JWT & Security Filtering**: [04-security-design.md](file:///Users/tataji/Projects/FinFlow/FinFlow/docs/technical-design/04-security-design.md#L35).
- **React 19 Rendering & Providers**: [01-frontend-technical-design.md](file:///Users/tataji/Projects/FinFlow/FinFlow/docs/technical-design/01-frontend-technical-design.md#L30).

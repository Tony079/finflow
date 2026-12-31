# FinFlow — Deployment, Infrastructure, and CI/CD Pipeline

## 1. Executive Summary

FinFlow supports multi-environment execution spanning local development, containerized infrastructure via **Docker Compose**, and container orchestration on **Kubernetes**. Continuous integration and image delivery are automated via **GitHub Actions**, publishing immutable release artifacts to the **GitHub Container Registry (GHCR)**.

---

## 2. Docker Architecture & Containerization

### 2.1 Dockerfiles Inventory

Only two microservices in the codebase currently contain Dockerfiles:
1. **`services/payment-service/Dockerfile`** ([Dockerfile](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/Dockerfile)):
   ```dockerfile
   FROM eclipse-temurin:21-jre
   WORKDIR /app
   COPY target/payment-service-*.jar app.jar
   EXPOSE 8081
   ENTRYPOINT ["java", "-jar", "app.jar"]
   ```
2. **`services/fraud-service/Dockerfile`** ([Dockerfile](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/Dockerfile)):
   ```dockerfile
   FROM eclipse-temurin:21-jre
   WORKDIR /app
   COPY target/fraud-service-*.jar app.jar
   EXPOSE 8082
   ENTRYPOINT ["java", "-jar", "app.jar"]
   ```

*Note on Missing Container Definitions*:
- `services/auth-service`: Does not currently contain a Dockerfile.
- `services/api-gateway`: Does not currently contain a Dockerfile.
- `frontend`: Does not currently contain a Dockerfile or Nginx container configuration.

---

## 3. Docker Compose Local Infrastructure

- **File**: [docker/docker-compose.yml](file:///Users/tataji/Projects/FinFlow/FinFlow/docker/docker-compose.yml)
- **Primary Role**: Orchestrates backing middleware services and the containerized `payment-service`, `fraud-service` and `notification-service` for local developer integration.

### 3.1 Service Inventory & Configuration

| Service Name | Base Image | Container Name | Host Port | Internal Port | Healthcheck Mechanism |
|---|---|---|---|---|---|
| `auth-db` | `postgres:17` | `finflow-auth-db` | `5432` | `5432` | `pg_isready -U postgres -d auth_db` |
| `payment-db` | `postgres:17` | `finflow-payment-db` | `5433` | `5432` | `pg_isready -U postgres -d payment_db` |
| `fraud-db` | `postgres:17` | `finflow-fraud-db` | `5434` | `5432` | `pg_isready -U postgres -d fraud_db` |
| `notification-db` | `postgres:17` | `finflow-notification-db` | `5435` | `5432` | `pg_isready` |
| `redis` | `redis:7` | `finflow-redis` | `6379` | `6379` | `redis-cli ping` |
| `kafka` | `apache/kafka:4.1.0` | `finflow-kafka` | `9092` | `9092` (host), `29092` (containers) | `kafka-topics.sh --list` |
| `payment-service` | Custom (Built from `../services/payment-service`) | `finflow-payment-service` | `8081` | `8087` | Inherits JRE process; depends on `payment-db`, `redis`, `kafka` |
| `fraud-service` | Custom (Built from `../services/fraud-service`) | `finflow-fraud-service` | `8082` | `8082` | Actuator readiness; depends on `fraud-db`, `kafka` |
| `notification-service` | Custom (Built from `../services/notification-service`) | `finflow-notification-service` | `8084` | `8084` | Actuator readiness; depends on `notification-db`, `kafka` |

### 3.2 Volume Storage
Five named Docker volumes ensure data persistence across container restarts:
- `auth-db-data` $\to$ `/var/lib/postgresql/data`
- `payment-db-data` $\to$ `/var/lib/postgresql/data`
- `fraud-db-data` $\to$ `/var/lib/postgresql/data`
- `notification-db-data` $\to$ `/var/lib/postgresql/data`
- `kafka-data` $\to$ `/var/lib/kafka/data`

---

## 4. Kubernetes Manifests Architecture

The Kubernetes deployment files are located under the `docker/` directory:

| Manifest File | Kind | Resource Name | Responsibilities & Settings |
|---|---|---|---|
| [payment-db-deployment.yaml](file:///Users/tataji/Projects/FinFlow/FinFlow/docker/payment-db-deployment.yaml) | `Deployment`, `Service` | `payment-db` | Runs `postgres:17` with container port 5432; ClusterIP service routing to port 5432. |
| [payment-service-deployment.yaml](file:///Users/tataji/Projects/FinFlow/FinFlow/docker/payment-service-deployment.yaml) | `Deployment` | `payment-service` | Pulls image `ghcr.io/tony079/finflow/payment-service:latest`, container port 8087, environment variables connecting to `payment-db:5432`, `redis:6379`, and `kafka:29092`. |
| [fraud-db-deployment.yaml](file:///Users/tataji/Projects/FinFlow/FinFlow/docker/fraud-db-deployment.yaml) | `Deployment`, `Service` | `fraud-db` | Runs `postgres:17` with container port 5432; ClusterIP service routing to port 5432. |
| [fraud-service-config.yaml](file:///Users/tataji/Projects/FinFlow/FinFlow/docker/fraud-service-config.yaml) | `ConfigMap` | `fraud-service-config` | Configures `DB_URL`, `DB_USERNAME`, `KAFKA_BOOTSTRAP_SERVERS`. |
| [fraud-service-secret.yaml](file:///Users/tataji/Projects/FinFlow/FinFlow/docker/fraud-service-secret.yaml) | `Secret` (Opaque) | `fraud-service-secret` | Sensitive strings: `DB_PASSWORD: postgres`. |
| [fraud-service-deployment.yaml](file:///Users/tataji/Projects/FinFlow/FinFlow/docker/fraud-service-deployment.yaml) | `Deployment` | `fraud-service` | Pulls image `ghcr.io/tony079/finflow/fraud-service:latest`, container port 8082, imports `envFrom` ConfigMap and Secret. |
| [redis.yaml](file:///Users/tataji/Projects/FinFlow/FinFlow/docker/redis.yaml) | `Deployment`, `Service` | `redis` | Runs `redis:7`, container port 6379. |
| [kafka.yaml](file:///Users/tataji/Projects/FinFlow/FinFlow/docker/kafka.yaml) | `StatefulSet`, `Service` | `kafka` | Runs `apache/kafka:4.1.0` as a single KRaft node, reachable in the cluster at `kafka:29092`; data on a persistent volume. |

*Observations on Kubernetes Setup*:
- All workloads specify `replicas: 1`.
- `kafka` is the only one with a persistent volume (2Gi). The databases lose their data when their pod is replaced.
- `kafka` is a single node without replication, encryption or authentication, so it is for development only.
- `fraud-service-deployment.yaml` attaches Actuator `livenessProbe` and `readinessProbe`. `payment-service` has no probes.
- Manifests for `notification-service`, `notification-db`, `auth-service`, `auth-db`, `api-gateway`, and `frontend` are not yet created in the Kubernetes directory.

---

## 5. CI/CD Pipeline: GitHub Actions

- **File**: [.github/workflows/ci.yml](file:///Users/tataji/Projects/FinFlow/FinFlow/.github/workflows/ci.yml)
- **Workflow Name**: `FinFlow CI`
- **Triggers**:
  - `push` to branch `main`.
  - `pull_request` targeting `main`.

### 5.1 Pipeline Execution Stages

```mermaid
flowchart TD
    A[Git Commit Push to main / PR] --> B[GitHub Actions Runner: ubuntu-latest]
    B --> C[Spin up Service Containers]
    C --> C1[auth-db: postgres:17 :5432]
    C --> C2[payment-db: postgres:17 :5433]
    C --> C3[fraud-db: postgres:17 :5434]
    C --> C4[redis: redis:7 :6379]
    C --> D[Action: actions/checkout@v4]
    D --> E[Action: actions/setup-java@v4 Java 21 Temurin]
    E --> F[Run: mvn clean verify]
    F --> G[Action: docker/login-action@v3 to ghcr.io]
    G --> H[Action: docker/build-push-action@v6 payment-service]
    H --> I[Push to ghcr.io/tony079/finflow/payment-service:latest]
    G --> J[Action: docker/build-push-action@v6 fraud-service]
    J --> K[Push to ghcr.io/tony079/finflow/fraud-service:latest]
```

### 5.2 Step-by-Step CI Lifecycle
1. **Containerized Test Harness**: Spins up four isolated GitHub Actions service containers (`auth-db`, `payment-db`, `fraud-db`, and `redis`) with native health checks (`pg_isready`, `redis-cli ping`).
2. **Checkout & JDK Configuration**: Checks out repository code and sets up Java 21 Temurin with Maven dependency caching.
3. **Build & Automated Testing**: Executes `mvn clean verify` across all modules:
   - Runs unit tests and Spring Boot integration tests (`*Test.java`).
   - Runs Liquibase schema validation.
   - Compiles JAR binaries under `services/*/target/`.
4. **Registry Authentication**: Logs in to GitHub Container Registry using `secrets.GITHUB_TOKEN`.
5. **Docker Build & Publish**:
   - Builds `services/payment-service` Dockerfile and pushes tag `ghcr.io/tony079/finflow/payment-service:latest`.
   - Builds `services/fraud-service` Dockerfile and pushes tag `ghcr.io/tony079/finflow/fraud-service:latest`.

### 5.3 Automated vs Manual Deployment Boundaries
- **Automated**: Test execution, Maven packaging, Docker image build, and GHCR registry push are 100% automated on push to `main`.
- **Manual / Not Automated**: Deployment to Kubernetes (`kubectl apply`) is **not** currently automated in the CI pipeline; it requires manual triggering or integration with a GitOps engine such as ArgoCD.

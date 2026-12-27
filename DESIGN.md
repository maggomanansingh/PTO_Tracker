# PTO Tracker design

## System design (request flow)
```mermaid
sequenceDiagram
  actor E as Employee
  participant A as Express API
  participant D as PostgreSQL
  participant M as Mail (Mailpit)
  actor H as HR
  E->>A: POST /api/leaves (from, to)
  A->>D: Lock user, check holidays, overlap, balance
  A->>D: Insert pending request
  A-->>E: 201 Created
  A-)M: Email to HR
  H->>A: PATCH /api/leaves/:id (approve or reject)
  A->>D: Update status
```

## Architecture
```mermaid
flowchart LR
  B[Browser: employee / HR] -->|HTTP :3000| S
  subgraph Docker Compose
    S[Helmet + rate limit] --> J[JWT auth + role check] --> R[Routes]
    R --> D[(PostgreSQL)]
    R -->|SMTP :1025| M[Mailpit :8025]
  end
```

## ERD
```mermaid
erDiagram
  users ||--o{ leave_requests : raises
  users |o--o{ leave_requests : decides
  users ||--o{ refresh_tokens : owns
  leave_types ||--o{ leave_requests : classifies
  users { int id PK
    text name
    text email UK
    text password_hash
    text role }
  leave_types { int id PK
    text name UK
    int annual_quota }
  leave_requests { int id PK
    int user_id FK
    int leave_type_id FK
    date from_date
    date to_date
    int days
    text reason
    text status
    int decided_by FK
    timestamptz decided_at
    timestamptz created_at }
  refresh_tokens { text token_hash PK
    int user_id FK
    timestamptz expires_at }
  holidays { date day PK
    text name }
```

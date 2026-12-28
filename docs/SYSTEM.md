# GEORICE Silago: technical guide

One web app for the Municipal Agriculture Office (MAO) of Silago. Instructions for staff are in [MAO_GUIDE.md](MAO_GUIDE.md) and for farmers in [FARMER_GUIDE.md](FARMER_GUIDE.md).

## Architecture

```mermaid
flowchart LR
  Farmer[Farmer phone, /farmer] --> App
  Staff[MAO and field staff] --> App[React app on Vercel]
  Visitor[Landing page] --> App
  App -->|row level security| DB[(Supabase PostgreSQL)]
  App --> Auth[Supabase Auth, staff only]
  App --> API[Vercel functions in api/] --> Gemini[Gemini, optional]
  API --> DB
  App --> Weather[Open-Meteo, 7-day forecast]
  App --> Tiles[Esri and OpenStreetMap tiles]
```

Stack: React 19, TypeScript, Vite, Tailwind CSS, Leaflet, Supabase, Vercel functions on Node 24. PostGIS is not used. Farm shapes are stored as coordinate lists and overlap is computed in the app and by a unique boundary key.

## Who can do what

| Area | Central Admin | Field staff (LFT) | Farmer with a card | Visitor |
|---|---|---|---|---|
| Farmer and farm records | All barangays | Assigned barangays | Own record, read only | Totals only |
| Programs, priority, list approval | Yes | Read the approved list of own barangays | No | Open programs |
| Give from stock | Yes | Assigned barangays | See what was received | Progress only |
| Stock deliveries, low level | Yes | Read | No | Names of items |
| Field reports | Add and answer | Add and answer in assigned barangays | Pest, flood and complaint for own farm | No |
| Notices | Everyone, a barangay or one farmer | A barangay or farmer they handle | Read own | No |
| Farming guides | Add, edit, delete | Read | Published | Published |
| Settings, accounts, backup, activity log | Yes | No | No | No |

The database enforces these rules with row level security and functions, so hiding a button is never the only protection.

## Database

```mermaid
erDiagram
  farmers ||--o{ registry_distribution : "receives"
  farmers ||--o{ registry_reports : "has"
  farmers ||--o| registry_farmer_cards : "holds one per farmer"
  farmers ||--o{ registry_crop_checks : "has"
  farmers ||--o{ registry_analyses : "has"
  farmers ||--o{ registry_priority_changes : "has"
  farmers ||--o{ registry_notices : "is told"
  registry_stock ||--o{ registry_distribution : "goes in and out"
  registry_distribution ||--o| registry_cancelled : "kept when deleted"
  registry_list_approvals }o--|| system_settings : "program"
  registry_reports ||--o| registry_report_photos : "photo"
  registry_reports ||--o{ registry_report_steps : "steps"
  registry_notices ||--o{ registry_notice_reads : "read by"
  admin_accounts ||--o{ registry_activity : "recorded"
  lft_technicians ||--o{ registry_activity : "recorded"
  registry_guides }o--|| admin_accounts : "written by"
```

`farmers` has one row per farm. Farms of one person share `farmer_group_id`. Links from `registry_reports`, `registry_notices` and `registry_farmer_cards` to a farm are checked by triggers and are not foreign keys, so history stays when a farm is deleted. Programs, past assistance and landing content are JSON values in `system_settings`.

Migrations are in `supabase/migrations`, in date order. The newest, `20261227000100_field_service.sql`, only adds tables, columns and rules and can be run again safely.

## Flowcharts

### Registration

```mermaid
flowchart TD
  A[Staff enters farmer and farm] --> B{Same person or RSBSA already registered?}
  B -->|Yes| C[Open the existing record and add the farm]
  B -->|No| D[Draw the boundary on the map]
  C --> D --> E{Boundary overlaps another farm?}
  E -->|Yes| F[Review with both farmers] --> G
  E -->|No| G[Save, waiting for the MAO] --> H[Field inspection]
  H --> I{MAO verifies?} -->|Yes| J[Verified, access code can be made]
  I -->|Needs revision| A
```

### Fair distribution

```mermaid
flowchart TD
  A[Add delivery with supplier and batch] --> B[Set up program, rate and rules]
  B --> C[System ranks farmers and splits the stock by barangay]
  C --> D[MAO checks names, reasons and amounts]
  D -->|Return with a note| B
  D -->|Approve| E[Signed list is kept]
  E --> F[Scan the card or find the farmer]
  F --> G{In the list, not yet served, enough stock?}
  G -->|No| H[Database refuses and says why]
  G -->|Yes| I[Farmer signs, receipt number is saved]
  I --> J[Stock goes down, farmer is told] --> K[Wrong amount? Complaint on the farmer page]
```

### Weather and harvest

```mermaid
flowchart TD
  A[Planting date and variety] --> B[Estimated harvest]
  C[Open-Meteo forecast near the farm] --> D
  B --> D{Heavy rain or strong wind in 7 days?}
  D -->|No| E[Keep the planned day]
  D -->|Yes, 5 days left or fewer| F[Check grain. Harvest only if 80 to 85 percent are golden]
  D -->|Yes, not ripe| G[Do not harvest. Prepare drainage]
  F --> H[Staff reviews and sends, saved with source, time and validity]
  G --> H
```

### Floods, pests and complaints

```mermaid
flowchart TD
  A[Farmer or staff sends a report with photo] --> B[New] --> C[Being checked, person assigned]
  C --> D{Found in the field?} -->|Yes| E[Confirmed, shown on the map and in reports]
  D -->|No| F[Not confirmed, never counted as damage]
  E --> G[Settled] --> H[Farmer sees each answer]
```

### AI analysis

```mermaid
flowchart TD
  A[Saved records] --> B[Rules in the app compute the figures] --> C[Missing data is listed]
  C --> D{Gemini key set?} -->|Yes| E[Gemini writes a summary of the same figures]
  D -->|No| F[Rule-based text] 
  E --> G[Staff reviews] 
  F --> G --> H[Only staff approve, release or change records]
```

## Outside services

| Service | Used for | State |
|---|---|---|
| Supabase | Database, staff sign-in, photos, documents | Required |
| Open-Meteo | 7-day forecast | Works, no key. It is a computer forecast and is always labelled so |
| Gemini | Photo first guess, written summary, assistant | Optional. Needs `GEMINI_API_KEY` in Vercel |
| PAGASA | Storm and flood warnings | Not connected. Staff copy the bulletin number into a notice |
| SMS | Text messages | Not connected. Notices are read in the app |
| Flood hazard map | Flood risk layer | Not available. The map shows real reports only |

## Registration details

- `farmers.farmer_sex` and `farmer_email` are optional. The older `sex` field in the code holds the **tenure**; do not mix them.
- `gps_accuracy_m` is what the phone reported. It stays empty when nobody measured it. Over 20 m, outside Silago, in another barangay or outside its own boundary is listed for checking, never rejected.
- Only the Central Admin can reject, with a reason, through `registry_reject_farmer`. The database then refuses every release to that farmer.
- `registry_documents` lists the files in the private bucket `farmer-documents`. Row security follows the staff member's barangays. A link works for one minute. The files are **not** in the system backup; download them from Supabase Storage.
- `registry_reports.water_depth_cm` is for flood reports only, and only when measured.
- Wind direction and thunderstorm come from Open-Meteo. They never change the harvest advice.

## Install, test and deploy

1. Use Node 24. Run `npm ci`, copy `.env.example` to `.env`, then `npm run dev`.
2. Run `node scripts/verify.mjs` for types, tests and build. Browser checks after a build: `node scripts/office-check.mjs` and `node scripts/service-check.mjs`. Set `WIDTH=390` for a phone. They use sample data and never touch the real database.
3. For a new database, run `supabase_schema.sql` and the migrations. For the live one, run the newest `SUPABASE_UPDATE.sql` in the Supabase SQL Editor. Save a backup first.
4. A push to `main` deploys to Vercel. Environment names are in `.env.example`. Only names starting with `VITE_` reach the browser. Never put a secret in one.

## Privacy and backup

- Farmer records are personal information under the Data Privacy Act of 2012 (RA 10173). The MAO should obtain each farmer's consent and name a data protection contact.
- The QR code contains a link with a random card number. It has no name, birthday, contact or RSBSA number. The PIN is stored only as a hash and five wrong tries lock the card for 15 minutes.
- Farm exports to GeoJSON include the farmer's name and exclude contact, birthday and address. Share them only with offices that need them.
- Every change is written to `registry_activity`. Approvals and priority changes cannot be edited or deleted.
- Save a backup every week in Settings. It includes the tables above except cards, which are made again when needed.

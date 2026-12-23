# Velora 2.0

Enterprise textile quality specification, composition master, approval workflow, buyer description, and RBAC management platform rebuilt from **Crimson 2.0**.

## Feature Migration Mapping (Crimson 2.0 → Velora 2.0)

| Crimson 2.0 Module | Velora 2.0 Implementation |
|---|---|
| `Composition.aspx` (12 Master Cards) | Composition Overview with live Total/Active counts |
| `UniquePacking.aspx` (`P`) | Unique Packing Qty & Form CRUD + toggle |
| `UniqueCountNumberWarp.aspx` (`WAS`) | Warp Count Number CRUD + toggle |
| `UniqueCountNumberWeft.aspx` (`WFS`) | Weft Count Number CRUD + toggle |
| `UniqueFabricComposition.aspx` (`F`) | Dual CGS/FPS Fabric Composition + auto-calculation |
| `FinisherDrawingWarp.aspx` / `Weft.aspx` (`WAD`/`WFD`) | Finisher Drawing Sliver Weight masters |
| `UniquePlyNo.aspx` (`T`) | Unique Ply Numbers master |
| `FinisherCardWarp.aspx` / `Weft.aspx` (`WAF`/`WFF`) | Finisher Card Sliver Weight masters |
| `BatchCompositionWarp.aspx` / `Weft.aspx` (`WAB`/`WFB`) | Multi-line Batch Blend builder with `%` and Jute Reqd. totals |
| `UniqueBagComposition.aspx` (`B`) | Normal/Square/Rectangular Bag Composition with CGS↔FPS auto-conversion |
| `QualityCreation.aspx` | All 12 End Products, Odd Quality, live composite code builder, 26 fields, duplicate matcher, searchable list |
| `QualityApproval.aspx` | Pending/Approved/Rejected queue, all 12 linked sub-tables, print sheet, reason-based Approve/Reject |
| `QualityBuyerDescription.aspx` | Multi-entry Buyer Descriptions, Group Description, Bale Wt., Packsheet Wt. editor |
| Enterprise Security & Admin | Individual accounts, `scrypt` password hashing, 13-action RBAC matrix + overrides, single active session per user, backend-enforced 15-min inactivity timeout, force logout, audit trail, login history |

## Local Development

```bash
cp .env.example .env
npm install
npm run dev
```

Visit `http://localhost:3000`. If `VELORA_ADMIN_USERNAME` and `VELORA_ADMIN_PASSWORD` are unset on first launch, complete the one-time **Initial Administrator Setup** form.

## Production Deployment

**Important:** Do **not** deploy this repository with **GitHub Pages**. GitHub Pages serves raw static files only, cannot compile `src/main.tsx`, and cannot run the Express backend (`server.ts`) required for authentication, RBAC, session enforcement, audit logs, and API routes.

Deploy Velora 2.0 using Node.js / Docker Compose on your Ubuntu 24.04 LTS server instead. See [docs/DEPLOYMENT_UBUNTU_24_04.md](docs/DEPLOYMENT_UBUNTU_24_04.md) and [database/velora2_schema.sql](database/velora2_schema.sql) for isolated deployment alongside existing applications and databases (targeting independent database `velora2`).

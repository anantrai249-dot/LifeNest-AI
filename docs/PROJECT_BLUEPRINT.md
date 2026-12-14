# LifeNest AI — Project Blueprint

**Project Title:** AI-Powered Family Medicine and Document Management Platform  
**Target Event:** AWS Amplify — Amplify Your Ideas Hackathon  
**Budget Constraint:** ₹0 (free-tier services only during prototype development)  
**Current Phase:** Phase 1 — Project Foundation & Design System

## 1. Problem Statement

Families often struggle to keep medical prescriptions, diagnostic reports, vaccination cards, medical bills, tablet stocks, dose schedules, and checkup appointments organized. Important records are frequently scattered across physical folders, phones, and messaging apps, leading to missed doses, duplicate medicine purchases, or confusion around doctor-recommended dietary restrictions.

## 2. Core Objectives

LifeNest AI provides a centralized, calm, and secure web application enabling users to:

- Maintain independent, private accounts with per-family-member organization.
- Upload, OCR-scan, review, and search medical and personal documents.
- Track medicine inventories and record confirmed tablet consumption atomically.
- Receive scheduled browser reminders **exclusively** for prescribed tablet consumption.
- Organize upcoming and completed health checkup appointments.
- Request on-demand dietary suggestions aligned with verified doctor instructions and nutritional data.
- Query an intelligent hybrid AI assistant about their own authorized records.

## 3. Mandatory Scope Boundaries

To keep the platform practical, safe, and focused, LifeNest AI explicitly excludes:

- Complex medical analytics dashboards, disease prediction, or digital twins.
- Wearable device integrations or hospital management features.
- Automated medical diagnosis, prescription generation, or dosage modification.
- Automatic reminders for inventory stock, expiry dates, checkups, or diet plans.
- Microservices, Kubernetes, Redis, Kafka, paid APIs, or subscriptions.

## 4. Planned Modules (Phased Roadmap)

1. **Personal & Family Profiles** (Phase 5)
2. **Document Scanner** — Tesseract.js OCR & PDF.js with mandatory user confirmation (Phase 6)
3. **Document Organizer** — Private Supabase Storage & PostgreSQL Full-Text Search (Phase 6)
4. **Medicine Inventory** — Atomic consumption & stock tracking (Phase 7)
5. **Tablet Reminders** — Supabase Cron + Web Push / VAPID (Phase 8)
6. **Health Checkup Scheduling** — Appointment records linked to documents (Phase 9)
7. **AI Diet Recommendations** — On-demand Gemini + USDA FoodData Central (Phase 10)
8. **Hybrid AI Assistant** — Deterministic routing before external LLM calls (Phase 10)

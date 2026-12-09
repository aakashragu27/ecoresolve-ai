---
title: EcoResolve AI service
emoji: 🌿
colorFrom: green
colorTo: green
sdk: docker
app_port: 7860
pinned: false
short_description: Agent pipeline for the EcoResolve AI MCA project
---

# EcoResolve AI service

FastAPI service with the EcoResolve agents: Intake, Vision (CLIP ViT-B/32),
Duplicate (CLIP + all-MiniLM-L6-v2), Priority, Recommendation (ChromaDB over a
curated knowledge base) and Report (PDF).

- `GET /health`: which agents are live
- `POST /analyze`: agents 1–5
- `POST /report/pdf`: agent 6

Source code: the `ai-service/` folder of the project repository. This Space is
deployed from it with `scripts/deploy_space.ps1`.

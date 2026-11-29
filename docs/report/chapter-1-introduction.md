# Chapter 1: Introduction

> Draft, 29 Nov 2026. Check the institution-specific details (programme name, guide, academic year) against the university MCA template before the Review 5 submission.

## 1.1 Background

Environmental problems in a city, such as illegally dumped plastic, overflowing sewage, a leaking
water main, smoke from open burning or a fallen tree, are usually first noticed by residents. The
channels for reporting them are slow and fragmented. A complaint is typically made by phone or on
a general grievance portal. It often lacks a precise location or a photograph, the same problem is
reported many times, and the person who reported it rarely learns what happened next.

Municipal departments face the opposite problem: a stream of unstructured complaints that must be
read, classified, checked for duplicates, prioritised and routed by hand before any work can start.
Issues near schools, hospitals or water bodies are not automatically treated as more urgent than
others.

Recent advances in general-purpose AI models make much of this triage automatable at low cost.
Zero-shot image classifiers such as CLIP can recognise a category from a photo without a custom
training set. Sentence-embedding models can measure how similar two descriptions are. Retrieval over
a small curated knowledge base can attach grounded, cited guidance to each report.

## 1.2 Problem statement

There is no simple, accessible way for a citizen to report a local environmental issue with
evidence (a photo and an exact location) and follow it to resolution. There is also no automated
way to turn such reports into categorised, de-duplicated and prioritised work items with
recommended actions that a reviewer can trust and verify.

## 1.3 Objectives

1. Let citizens register, log in and submit an issue with one photo, a description, a map location
   (GPS by default, adjustable with a draggable pin), nearby sensitive locations and the affected area.
2. Process each report through a pipeline of seven cooperating agents:
   1. **Intake** validates the report and masks personal data such as phone numbers and emails.
   2. **Vision** assigns one of seven categories with a confidence score and flags low-confidence results (below 0.45) for review.
   3. **Duplicate** detects likely repeats using distance, time window and image and text similarity.
   4. **Priority** computes a 0–1 score and a High/Medium/Low band with a per-factor breakdown.
   5. **Recommendation** retrieves precautions, the responsible department and action steps, each with a source.
   6. **Report** produces a downloadable PDF incident report.
   7. **Analytics** turns the stored results into dashboards and evaluation metrics.
3. Give reviewers a queue with filters, a controlled status flow (Submitted → Verified → Assigned →
   In progress → Resolved, with Rejected and Duplicate as early exits), the ability to correct the
   AI's category, and an analytics dashboard with a hotspot map, weekly trends, median resolution
   time and AI–reviewer agreement.
4. Keep every AI decision explainable (confidence and factor contributions are shown) and logged
   (each agent step is recorded with its duration and errors).
5. Ensure a citizen's report is never lost: if the AI service is unavailable, the report is still
   saved and can be re-analysed later.

## 1.4 Scope

**In scope.** A mobile-friendly web application with two roles, citizen and reviewer. Admin is a
reviewer who can also manage user roles. The scope covers 20 functional requirements and
9 non-functional requirements, covering usability on 360 px screens, performance, security,
privacy, reliability, explainability, cost, maintainability and accessibility. The system is
deployed on free-tier cloud services and evaluated on a labelled set of about 100 images.

**Out of scope.** Native mobile apps, integration with real municipal ticketing systems, SMS or
push notifications, multilingual input, and training or fine-tuning custom vision models. These
are discussed as future scope in Chapter 7.

## 1.5 Methodology overview

The system has three services in one repository:

- a **React** single-page application built with Vite and Material UI;
- a **Node.js/Express** REST API with **MongoDB Atlas** for data and **Cloudinary** for photos;
- a stateless **Python/FastAPI** AI service hosting the agent pipeline, using CLIP ViT-B/32,
  all-MiniLM-L6-v2 and ChromaDB.

Development followed thin vertical slices. Each slice delivered one feature through every layer
it needed and was deployed to the live URL. Four principles guided the build:

- request and response contracts were fixed before coding;
- the website was built against a stub AI endpoint, and each agent later replaced its part of the stub;
- seed data was created early;
- all tunable thresholds and weights were kept in configuration rather than code.

Testing combines Playwright end-to-end tests, a Rest Assured API suite and pytest unit tests for
the agents. The AI components are evaluated quantitatively: accuracy, per-class precision and
recall, and a confusion matrix for the Vision agent, plus a built set of pairs for the Duplicate agent.

## 1.6 Organisation of the report

- **Chapter 2**, Literature survey: existing civic reporting systems and the AI techniques used.
- **Chapter 3**, System analysis: functional and non-functional requirements and feasibility.
- **Chapter 4**, System design: architecture, data-flow, ER, use-case and sequence diagrams, and the database and API design.
- **Chapter 5**, Implementation: each service and agent, with code excerpts and screenshots.
- **Chapter 6**, Testing and results: test cases and the model evaluation.
- **Chapter 7**: conclusions and future scope.

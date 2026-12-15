---
title: Commercial Animal Health Wearable — End-to-End Hardware to Cloud
publishDate: 2026-12-10 00:00:00
img: /assets/cover-animal-wearable.svg
img_alt: End-to-end hardware to cloud architecture for animal health wearable
description: Shipped commercial IoT wearable for livestock and companion animals, engineered with duty-cycled power budgeting, decoupled MLOps/DevOps pipelines, and in-app firmware OTA.
role: "Product Lead Engineer (Hardware-to-Cloud)"
status: "Shipped Commercial Product"
coreFocus: "Duty-Cycled Power Budgeting, Decoupled Ingestion & MLOps, Field Fleet OTA Management"
projectType: "flagship"
visibility: "nda-sanitized"
featured: true
featuredOrder: 2
tags:
  - Hardware-to-Cloud
  - ESP32-S3
  - FastAPI
  - MLOps
  - OTA
---

## 1. Context & Constraints

This project involved taking a commercial health-monitoring wearable for **companion animals (dogs)** and **livestock (cattle)** from architecture through field deployment. The system tracked multi-dimensional behavioral and physiological states—including health, stress, location, and emotional indicators for dogs, and health, stress, and heat (estrus) cycles for cattle.

Owning the pipeline from embedded hardware to cloud analytics meant balancing four competing constraints:

- **Battery Longevity vs. Signal Resolution:** Continuous high-frequency sensor streaming drains a compact wearable battery in hours, yet sparse sampling destroys the temporal patterns needed for accurate ML classification.
- **Dual-Track Operations (DevOps + MLOps):** The application backend (user APIs, device state, alerts) and the machine learning pipelines (feature extraction, model inference, retraining) needed to evolve independently without breaking synchronization.
- **Post-Deployment Maintainability:** Devices deployed in the field across non-technical end users could not be recalled for firmware bug fixes or sensor-tuning updates.
- **Cross-Functional Delivery:** Hardware firmware, backend services, ML analytics, and mobile applications had to integrate cleanly under tight startup release cycles.

## 2. System Architecture

The system separates low-power edge acquisition from cloud ingestion, isolating real-time application APIs from asynchronous ML inference while closing the loop with in-app OTA updates.

```mermaid
flowchart TD
    subgraph Edge_Device ["Wearable Node (Duty-Cycled)"]
        SENS["IMU & Location Sensors<br/>(10s Burst / 2-Min Interval)"]
        FW["Embedded Firmware<br/>(Sleep / Wake & Telemetry)"]
        SENS --> FW
    end

    subgraph Ingestion_DevOps ["Application Backend (DevOps)"]
        GW["Telemetry Ingestion<br/>(MQTT / REST API)"]
        DB[("Time-Series &<br/>Device State DB")]
        API["App Backend API<br/>(FastAPI / Alerts)"]
        GW --> DB
        DB --> API
    end

    subgraph Analytics_MLOps ["Analytics Engine (MLOps)"]
        PIPE["Feature Extraction &<br/>Health / Stress / Heat Models"]
        DB --> PIPE
        PIPE --> DB
    end

    subgraph Client_OTA ["Mobile App & Fleet Lifecycle"]
        APP["User App<br/>(Health Insights & Alerts)"]
        OTA["In-App Firmware OTA<br/>(Version Check & Push)"]
        API --> APP
        APP --> OTA
    end

    FW -- "Burst Telemetry" --> GW
    OTA -. "Firmware Update" .-> FW
```

## 3. Key Engineering Trade-offs

### 3.1 Power-vs-Resolution Budgeting (10s / 2-Minute Duty Cycle)

- **The Problem:** Streaming continuous IMU and location data kept the radio and MCU awake, making multi-day battery life impossible on a wearable form factor.
- **Options Rejected:** Continuous streaming with a larger battery (too heavy/bulky for companion animals) or ultra-sparse single-point polling (missed behavioral motion signatures required for stress and heat detection).
- **The Solution:** Engineered a **duty-cycled telemetry schedule—capturing 10 seconds of high-resolution sensor bursts every 2 minutes** (~8.3% active duty cycle). This allowed the MCU and radio to spend over 90% of their lifecycle in low-power sleep while preserving enough continuous window data for downstream ML models to reliably estimate health, stress, and heat states.

### 3.2 Decoupling Backend DevOps and MLOps Without Losing Sync

- **The Problem:** Running ML inference directly inside the core application backend created tight coupling—heavy model updates risked taking down user-facing APIs, while backend deployments disrupted analytics pipelines.
- **Options Rejected:** Monolithic API-plus-inference deployment (fragile scaling and deployment bottlenecks) or fully manual batch-processing scripts (too slow for timely health/heat alerts).
- **The Solution:** Architected **separate, independently deployable DevOps and MLOps workflows synchronized through a shared data contract**. The backend handled high-availability telemetry ingestion, device state, and user alerts, while the MLOps pipeline consumed persisted windows asynchronously and wrote structured health/stress scores back to the datastore. Both teams could ship updates on their own cadence without breaking production.

### 3.3 Zero-Recall Fleet Management via In-App Firmware OTA

- **The Problem:** Once wearables shipped to customers, tuning sensor thresholds, patching edge bugs, or rolling out power optimizations physically was impossible.
- **Options Rejected:** Requiring users to connect devices via USB to a PC (unacceptable UX for pet owners and farm operators) or shipping locked "fire-and-forget" firmware.
- **The Solution:** Built an **in-app Over-the-Air (OTA) firmware update flow**. The mobile application checks firmware version compatibility against the backend, downloads verified binaries, and orchestrates safe updates directly to the wearable—turning field maintenance into a seamless user-triggered workflow.

## 4. Failure Modes & Verification

- **Telemetry Loss & Intermittent Connectivity:** Validated burst buffering and retry logic against drop-offs in rural/outdoor environments so missed upload windows did not corrupt device state or lock the radio in an active search loop.
- **Cross-Layer Integration Testing:** Verified end-to-end data integrity from raw fixed-point IMU payloads on the device through ingestion, ML scoring, and mobile alert rendering before field rollouts.
- **Safe OTA Rollouts:** Tested interrupted transfers and version-mismatch edge cases to prevent bricking deployed units during in-app updates.

## 5. Outcome & Tech Stack

- **Outcome:** Successfully shipped a commercial hardware-to-cloud wearable platform covering both livestock and companion-animal use cases, owning cross-functional architecture across firmware, backend, MLOps, and mobile integration.
- **Edge & Hardware:** ESP32-S3, 6-Axis IMU, GPS, Wi-Fi / Cellular, Low-Power Duty Cycling, In-App OTA.
- **Backend & MLOps:** Python, FastAPI, MQTT / REST Ingestion, Time-Series & Relational Databases, Decoupled ML Analytics Pipeline, Docker / Cloud DevOps.
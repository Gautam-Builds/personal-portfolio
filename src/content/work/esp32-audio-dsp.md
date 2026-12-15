---
title: Real-Time Stereo Audio DSP & Wear-Sensing Edge Recorder
publishDate: 2026-12-14 00:00:00
img: /assets/cover-esp32-audio.svg
img_alt: System architecture diagram for ESP32-S3 audio recorder
description: Production ESP32-S3 firmware featuring 20ms frame-based noise cancellation under an Arduino constraint, multi-sensor wear detection, and 4-bit SDMMC cloud sync.
role: "Lead Embedded Firmware Engineer (Freelance)"
status: "Production-Ready Firmware"
coreFocus: "Real-Time Edge DSP, Multi-Sensor Power Management, Resilient Storage-to-Cloud Sync"
projectType: "flagship"
visibility: "nda-sanitized"
featured: true
featuredOrder: 1
tags:
  - ESP32-S3
  - C/C++
  - Edge DSP
  - FreeRTOS
---

## 1. Context & Constraints

This project required taking a wearable stereo audio recorder from hardware bring-up to production-ready firmware on an **ESP32-S3**. The device needed to capture clean, intelligible audio autonomously, manage its own power states based on user wear behavior, and reliably offload recordings to a cloud backend.

The architecture was shaped by four hard real-world constraints:

- **Framework & Budget Constraint:** The client mandated the **Arduino-ESP32** framework to control development cost and timeline, ruling out Espressif’s native ESP-IDF Audio Front-End (`esp-sr`) pipeline.
- **Real-Time Concurrency:** Simultaneous stereo I2S audio capture, frame-level noise cancellation/DSP, and SD card writes had to run without buffer underruns or dropped audio frames.
- **Power & Storage Economics:** False-positive wake events directly degrade battery life, fill local storage with dead air, and waste cloud upload bandwidth.
- **Data Integrity:** Sudden power loss or intermittent Wi-Fi could not corrupt active recordings or lose previously captured audio.

## 2. System Architecture

The firmware operates as an event-driven state machine that keeps the ESP32-S3 in deep sleep until validated wear/motion triggers transition it into active stereo capture and chunked storage.

```mermaid
flowchart TD
    subgraph Wake_Layer ["Low-Power Sensing & Wake"]
        IMU["6-Axis IMU<br/>(Motion / Orientation)"]
        PROX["Optical Proximity<br/>(Wear Detection)"]
        SM{"State Machine<br/>(Standby / Active)"}
        IMU --> SM
        PROX --> SM
    end

    subgraph Audio_Pipeline ["Real-Time Audio & DSP"]
        I2S["Stereo I2S Capture<br/>(16 kHz, 16-bit PCM)"]
        RB["Ring Buffer"]
        DSP["Frame-Based DSP<br/>(20ms Noise Cancellation)"]
        I2S --> RB --> DSP
    end

    subgraph Storage_Cloud ["Resilient Storage & Sync"]
        SD["4-Bit SDMMC<br/>(Chunked WAV Files)"]
        THRESH{"Storage Threshold<br/>Reached?"}
        CLOUD["Cloud REST API<br/>(Batch Upload)"]
        DSP --> SD --> THRESH
        THRESH -- Yes --> CLOUD
        THRESH -- No --> SM
    end

    SM -- Validated Wake --> I2S
```

## 3. Key Engineering Trade-offs

### 3.1 Real-Time Noise Cancellation Under an Arduino Constraint

- **The Problem:** On an ESP32-S3, the textbook approach for on-device noise suppression is Espressif’s ESP-IDF `esp-sr` framework. However, migrating the entire product to ESP-IDF was out of budget for the client.
- **Options Rejected:** Offloading raw, unprocessed stereo audio to the cloud (too bandwidth-heavy and degraded downstream transcription quality) or running heavy ML-based denoising models on-chip (exceeded RAM/CPU headroom alongside Wi-Fi and SDMMC).
- **The Solution:** Engineered a deterministic audio pipeline inside Arduino-ESP32 using a **decoupled ring buffer** between the I2S DMA reads and a lightweight **20 ms frame-based DSP stage (SpeexDSP)**. This kept CPU utilization predictable and prevented SD write latency spikes from dropping incoming audio frames—delivering production noise cancellation without blowing the client's framework budget.

### 3.2 Multi-Sensor Fusion to Eliminate False Positives

- **The Problem:** Relying on a single sensor for wear detection or raise-to-wake caused frequent false triggers—pocket movement tripped the IMU, while tabletop placement or stray objects tripped the proximity sensor.
- **Options Rejected:** Aggressive single-sensor thresholding (reduced false positives but made legitimate wake-ups sluggish and unreliable).
- **The Solution:** Built a **gated multi-sensor state machine** combining 6-axis IMU orientation/motion signatures with optical proximity readings. A transition from `STANDBY` (deep sleep) to `ACTIVE` only fires when both physical wear state and intentional motion criteria align, with debounced exit timers before returning to sleep. This protected battery life, SD card wear, and cloud ingestion costs.

### 3.3 Chunked 4-Bit SDMMC Storage & Threshold-Based Cloud Sync

- **The Problem:** Streaming audio continuously over Wi-Fi drains a wearable battery rapidly, while writing a single monolithic WAV file risks total file corruption if the battery dies mid-session.
- **Options Rejected:** SPI-mode SD access (too slow and CPU-intensive for concurrent stereo DSP) and real-time WebSocket streaming.
- **The Solution:** Adopted **4-bit SDMMC** for high-throughput, low-overhead writes and segmented recordings into **fixed-duration temporary chunks** that finalize cleanly into standard WAV files. Wi-Fi remains completely off during capture; the device only connects and batch-uploads to the cloud REST endpoint once local storage crosses a configurable threshold, then clears verified chunks.

## 4. Failure Modes & Verification

Because wearable hardware fails in messy, non-deterministic ways, verification was structured bottom-up:

- **Hardware-Isolation Testing:** Validated I2S clock integrity, 4-bit SDMMC mount/write throughput, and I2C sensor bus stability independently before integrating the full state machine.
- **Fault Recovery:** Implemented explicit `SystemState` and `ErrorCode` handling for SDMMC mount failures, partial chunk writes, and interrupted HTTP uploads so the device degrades gracefully rather than hanging in an active high-current state.
- **Power-State Validation:** Verified deep-sleep current draw and wake-source latency across repeated wear/unwear cycles to ensure no peripheral (I2S, SDMMC, or Wi-Fi) leaked current in standby.

## 5. Outcome & Tech Stack

- **Outcome:** Delivered clean, modular, production-ready firmware covering stereo audio capture, on-device noise cancellation, wear-detection state management, and threshold-driven cloud uploads.
- **Hardware & Protocols:** ESP32-S3, Stereo I2S MEMS Microphones, 6-Axis IMU, Optical Proximity Sensor, 4-Bit SDMMC, I2C, Wi-Fi.
- **Firmware & DSP:** C/C++ (Arduino-ESP32), FreeRTOS primitives, Ring Buffers, SpeexDSP (16 kHz / 16-bit PCM), REST/JSON Cloud Sync.

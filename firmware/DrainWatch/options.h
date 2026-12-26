#pragma once
// Copy the four definitions below into a local secrets.h, then change them there.
// Only the hostname belongs in CLOUD_HOST (no https:// or trailing slash).
#if __has_include("secrets.h")
#include "secrets.h"
#else
#define WIFI_NAME ""
#define WIFI_PASSWORD ""
#define CLOUD_HOST ""
#define WRITE_TOKEN ""
#endif

// Classroom defaults. Measure from the transducer face to the dry bottom.
// Depths are millimetres. The plate reads lower as it gets wetter.
constexpr int HEIGHT_MM = 500;
constexpr int DRY_ADC = 1023;
constexpr int WET_ADC = 300;
constexpr bool ACTIVE_LOW = true;
constexpr bool STARTUP_CHIRP = true;
static_assert(HEIGHT_MM >= 100 && HEIGHT_MM <= 3500, "Check mounting height");
static_assert(WET_ADC >= 0 && WET_ADC < DRY_ADC && DRY_ADC <= 1023, "Check A0 calibration");

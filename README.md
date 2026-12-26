# DrainWatch

A single-inlet flood monitoring prototype for CPC357, IoT Architecture & Smart Applications. A NodeMCU ESP8266 estimates water depth and interprets a rain plate and an infrared obstruction sensor. It drives a local active buzzer and posts to a Cloudflare Worker. A SQLite-backed Durable Object stores recent observations. The English dashboard works on desktop and mobile. This is a teaching prototype, unsuitable for public safety decisions.

![Dashboard with simulated rain and blockage](docs/dashboard.png)

## Recommended path for the two-person demonstration

Use a single sender. For USB v3.1, use Flash.html to install the board build once. Pulse mode at 2 kHz is the default on a fresh board. An existing EEPROM selection takes priority. For calibration change diagnostics/DrainWatchUSB/DrainWatchUSB.ino and upload from Arduino IDE or run `pio run -d diagnostics -t upload`. Rebuilding the web installer is only necessary to distribute your customised binary. Keep the laptop connected.

1. With Node 24, run `npm ci`, `npx wrangler login` and `npm run deploy`. Register a workers.dev subdomain if needed. Check service name and quotas first.
2. Generate a random write token locally with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Protect it. Run `npx wrangler secret put WRITE_TOKEN` and paste it into the prompt.
3. Open /DrainWatch.html at your own deployed workers.dev origin. Connect USB, enter the token and enable cloud sync. The token stays in tab memory during upload. A sequence number and POST 201 indicate receipt. The gateway posts fresh samples every 15 seconds with a 4-second minimum interval on changes. It requires an open tab. Closing the serial session stops sync. Offline files and personal preview URLs have no relay controls.
4. Open the deployed root on another device. Check the live trend, data age and CSV. Only the connected computer can silence the physical buzzer. The optional muted boolean preserves the underlying alarm state. The direct Wi-Fi build below is an alternative for standalone use. It lacks serial mute.

## USB bench test

Open **public/usb.html** in desktop Chrome or Edge on the computer connected to the board. The same standalone file is distributed as USB.html. When deployed, open /usb.html. Close serial monitors, select the baud rate set by the device (115200 for this build), then allow access to the board's serial port. Opening a port may reset the board. No firmware is written. The page shows raw text and reads newline-delimited JSON or labelled sensor values. Blank values indicate missing or stale data. An optional measured height in cm is used only for distance-only inputs. The browser does not upload serial data. Cloud operation requires the separate firmware setup below.

## Quick start

Open **public/index.html** directly for an offline simulation. The controls change synthetic values in memory only. The deployed root uses the API, with no fallback to invented data. The URL suffix `/?demo` opens the simulation on a deployed site.

## Hardware and safety

NodeMCU 1.0 (ESP-12E, nodemcuv2), HC-SR04, analog rain plate module, digital IR module, 3.3 V logic-compatible active buzzer module, USB data cable and supply, common ground, jumper wires, breadboard, 1% 2.2 kΩ and 3.3 kΩ resistors or a suitable level shifter, dry mount, ruler and test tray.

| Module | Signal | Supply |
|---|---|---|
| HC-SR04 | TRIG to D5 (GPIO14), ECHO via divider to D6 (GPIO12) | VU, verified USB 5 V |
| Rain module | AO to A0, DO disconnected | 3V3 |
| IR | OUT to D1 (GPIO5), low when obstructed | 3V3 |
| Active buzzer module | IO to D2 (GPIO4), 2 kHz pulse, verify idle polarity | 3V3 if rated, otherwise use a suitable driver |

Power off before rewiring. Connect every GND together. Connect ECHO to 2.2 kΩ, then the D6 junction, then 3.3 kΩ to GND. Nominal output is 3.0 V at 5 V input. Never connect a 5 V echo directly. Verify the board's A0 full-scale rating before attaching AO. A bare ESP8266 ADC takes only 1 V. Add attenuation if necessary. Check VU availability and the buzzer input for pull-ups to 5 V. Keep electronics dry. The non-waterproof HC-SR04 is for sheltered bench use.

## Build and calibrate

1. Install [VS Code with PlatformIO IDE](https://platformio.org/install/ide?install=vscode) or PlatformIO Core 6.x. Install the USB bridge driver for your board if needed. Open this directory containing platformio.ini. The ESP8266 platform 4.2.1 installs the Arduino core and built-in network libraries. No external sensor library is required.
2. Keep secrets.h absent for initial serial checks. Use PlatformIO Upload, or run `pio run -t upload` followed by `pio device monitor -b 115200`. Close Serial Monitor before flashing again. Arduino IDE 2 with ESP8266 core 3.1.2 and NodeMCU 1.0 is an alternative for firmware/DrainWatch/DrainWatch.ino. PlatformIO is the tested build route.
3. Place the HC-SR04 perpendicular to a flat target. Measure the dry gap in mm and set HEIGHT_MM in firmware/DrainWatch/options.h. Record repeated dry and wet rain_adc readings, set DRY_ADC and WET_ADC to their respective typical 0–1023 values. Check that wet readings decrease. Confirm D1 is high when clear. If the active buzzer sounds continuously at NORMAL, verify the driver and change ACTIVE_LOW as appropriate. A short reset chirp tests output only. Rebuild after edits.
4. Check first with a flat target at known distances. Keep a gap of at least 2 cm and the board away from water. The default mounting height is 500 mm and the wet endpoint 300. These are uncalibrated examples. Run the regression tests on the stock calibration before changing it.

## Deploy the cloud service and pair the board

Use Node.js 24 LTS with npm, Python 3.10+, and a Cloudflare account with Workers and a workers.dev subdomain. The lockfile pins Wrangler. Check current provider quotas before deploying. Use a fresh Worker name in wrangler.jsonc if there is an existing service of that name. One installation represents one station.

1. From the project root run `npm ci`, then `npx wrangler login` and `npm run deploy`. Complete the browser login and first-time workers.dev registration if prompted. The migration creates the SQLite-backed class automatically. No D1 database ID is needed. Writes remain disabled until a secret is set.
2. Run `python tools/setup.py` locally (on some systems use python3 or py). Enter the displayed base HTTPS URL and your 2.4 GHz network details in a private terminal. The script creates firmware/DrainWatch/secrets.h and generates a random write token. It does not contact any service. If editing by hand, copy the four definitions from options.h and use a random 64-character hex token. CLOUD_HOST is just the hostname.
3. Run `npx wrangler secret put WRITE_TOKEN`. Paste the generated WRITE_TOKEN value without quotes. Never paste Wi-Fi credentials into Wrangler. Keep the header and compiled network firmware private.
4. Upload again and monitor the serial port. Successful writes print **POST 201**. Open the base URL on another device. Run `python tools/verify.py` with the base URL to check for two distinct receipt times. Compare seq and readings at /api/readings?limit=1 with the corresponding serial JSON. Trigger a controlled change and verify the chart, inlet and buzzer.
5. The root and read endpoint are public by design. Only upload anonymised measurements. Do not add GPS, addresses or names. Keep the write token on the device and in Worker secrets. Rotate it in both places if exposed. Do not share .pio, .wrangler, .dev.vars, binary images or secrets.h. Remove the deployment when no longer needed after assessment.

## Behavior and data contract

A group of three pings, plate samples and IR votes starts about every 2 s. The median uses zero sentinels for invalid echoes and needs two valid returns. A group with just two returns uses the smaller gap. Three A0 values are averaged. Two low IR votes indicate a possible blockage. Uploads normally follow ~15 s intervals (16 s on an uninterrupted 2 s loop). State changes and retries have a 4 s minimum spacing. Only the latest state is sent. Offline data is not queued. TLS uses NTP time and GTS / ISRG root certificates in roots.h. Synchronous network delays can extend the sample interval.

Depth = max(0, dry gap − measured gap). Wetness = rounded and clamped 100 × (dry ADC − reading)/(dry ADC − wet ADC). The 15% wetness flag indicates plate contact, not mm/h. State precedence:

| State | Condition | Buzzer |
|---|---|---|
| SENSOR_FAULT | Gap outside 20 mm to HEIGHT_MM + 20 mm | Retains previous command |
| FLOOD_CRITICAL | Depth ≥70% of mount height, held until below 64% | On |
| WARNING | Depth ≥40% or wet and blocked | Off |
| WATCH | Wet or blocked | Off |
| NORMAL | Remaining valid cases | Off |

POST /api/readings requires application/json and Authorization: Bearer plus the secret. Example with the stock profile:

```json
{"seq":1,"height_cm":50.0,"distance_cm":43.9,"water_level_cm":6.1,"rain_adc":1023,"rain_intensity":0,"is_raining":false,"drain_blocked":false,"alarm":false,"status":"NORMAL"}
```

An invalid gap sets both distance and level to null. Each accepted POST gets a server receipt timestamp (ts, UTC milliseconds) and returns 201. seq resets on boot. GET /api/readings?limit=120 returns chronological rows, peak_cm, faults and server_ms. The most recent 5,760 records are retained, about one day at 15 s spacing. Polling is every 5 s. A gap over 45 s breaks the plot and old data raises a stale banner. CSV timestamps use UTC. The table uses Malaysia time. Changing mount height changes the physical reference, so start a separate deployment for a new site.

## Reproduce tests

Run `npm ci` and `npm test` before calibration with Node.js 24 and g++ with C++17 (Linux, macOS with command-line tools, or WSL). This compiles tests/logic.cpp against the same headers as the firmware, posts 13 records to an isolated local Worker and checks validation, fault counts, peak and limits. No cloud credentials are required. `npx wrangler deploy --dry-run` checks packaging. `npm run dev` starts localhost:8787. Optional local writes use WRITE_TOKEN in an ignored .dev.vars file with a separate test token of at least 32 characters. Run `pio run` for a firmware build.

## Troubleshooting

- No POST lines: check the four header values, 2.4 GHz Wi-Fi, NTP access and captive portals. Negative codes suggest DNS, TLS or connectivity issues. Check current trust roots if the provider changes issuer. Keep certificate verification enabled.
- 401: token mismatch. 503: missing secret. 422: check units, booleans and status. An empty feed is normal before first upload. A stale warning needs a fresh POST.
- Constant invalid range: check common ground, divider orientation, dry gap, perpendicular alignment and minimum range. Reflective IR can react to hands, sunlight or water. Confirm suspected obstructions manually.

## Files and attribution

firmware/DrainWatch contains acquisition, pure decision logic, calibration and certificate anchors. src/worker.js serves the API, public/index.html contains the dependency-free UI, tests/ holds the integration checks, tools/ includes pairing and verification, and docs/ contains project materials. Public GTS and ISRG trust anchors come from Debian ca-certificates. Cloudflare Workers, PlatformIO and ESP8266 Arduino are third-party tools. The rubric requires original group work. Review, adapt and validate this implementation, document actual contributions and disclose assistance according to course rules.

## Standalone browser installer for USB tests

**public/Flash.html** is the same offline installer as Flash.html in the distribution. Use desktop Chrome or Edge, close other serial connections and check the echo divider before starting. Flashing replaces the running program. The installer requires an ESP8266 with 4 MB flash and a verification-capable loader. Keep power connected until verification completes. The installer reopens the same port at 115200. If auto reset fails, press RST once and use the connect button.

This bench firmware in diagnostics/DrainWatchUSB samples once per second and prints JSON even when echo acquisition fails. It uses the default 500 mm mount height, 1023/300 ADC endpoints and an active-low buzzer. It reports valid out-of-mount distances separately with a null depth. It has no cloud upload. For cloud integration use the main project and its calibration instructions instead. A standalone RAW/ROW value is displayed as an unidentified reading because a single number cannot identify its source.

To rebuild the bench installer with Node 24, Python 3 and PlatformIO, run these commands from the repository root. Embedded third-party notices are included on the installer page.

```sh
pio run -d diagnostics
cd diagnostics/installer
npm ci
npx esbuild entry.js --bundle --format=iife --target=chrome110 --minify --outfile=bundle.js
python assemble.py . ../.pio/build/nodemcuv2/firmware.bin
```

### USB v3 independent buzzer test

Use Flash.html to install v3. A firmware update replaces the existing sketch. For a supervised bench test, try the 2 kHz pulse, steady low and steady high outputs. The v3 board allows testing even while an automatic alarm is active. Each test temporarily takes control of D2, with 0.5 s off, 1.8 s on and 0.5 s off for that drive mode. The device resumes the latest automatic decision at the end, including if the browser is closed. A missing echo retains a prior alarm until a valid depth clears it. The page flags contradictory alarm and status fields.

Listen for a sustained sound during the on interval. Click Save to retain the selected mode in emulated EEPROM. At the default 50 cm height, test a 10 cm gap to trigger the alarm and 25 cm to clear it. D2 HIGH is idle for an active-low module. The pin label reports the command only. This bench firmware does not modify the separate network build.

### Manual silence in USB v3.1

Flash.html adds a manual silence button. It sends DW:MUTE to the D2 board and waits for confirmation. The sensor state and automatic alarm decision remain visible. A muted alarm stays silent through missing echoes. A valid recovery re-arms the next alarm. A reset clears silence. The serial field muted records this separately from alarm. This requires the v3.1 USB firmware.

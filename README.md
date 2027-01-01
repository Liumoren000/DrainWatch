# DrainWatch

DrainWatch monitors one drain inlet near a pedestrian route. An ESP8266 estimates depth from an ultrasonic echo and checks plate wetness and an infrared beam. The local buzzer responds to critical depth even if the browser is offline. A caretaker can see which samples warrant an earlier inspection and review the sequence around an alarm. This is a supervised CPC357 teaching prototype, unsuitable for emergency decisions.

[Cloud dashboard](https://drainwatch-cpc357.tieqi23.workers.dev/) · [USB station](https://drainwatch-cpc357.tieqi23.workers.dev/DrainWatch.html) · [Explicit simulation](https://drainwatch-cpc357.tieqi23.workers.dev/?demo) · [Test record](docs/test-results.txt)

![Architecture of the USB gateway and independent local alarm](docs/architecture.svg)

## Run the existing station

Only the operator needs a private write token. Visitors can read the cloud dashboard. If the device has stopped sending, the site shows historical readings as stale or waits for the first packet. The live route never invents data. The separate simulation operates entirely in browser memory.

1. Check the power and wiring below **before connecting USB**. Use a desktop Chrome or Edge window on the computer connected by data cable. Close serial monitors and other tabs that own the port.
2. If USB v3.1 is already running, skip installation. Otherwise use [Flash.html](https://drainwatch-cpc357.tieqi23.workers.dev/Flash.html) only on a verified 4 MB NodeMCU ESP8266. Flashing replaces the existing program. Back it up first. The prebuilt image uses the classroom calibration. Disconnect this page when finished.
3. Open the USB station, choose **Connect USB**, then select the device. Check the changing sequence number, air gap, depth, raw ADC, wetness and inlet status. Opening the port may reset the board. A single RAW value is insufficient. Use [usb.html](https://drainwatch-cpc357.tieqi23.workers.dev/usb.html) for raw output and buzzer trials instead. Neither diagnostics page uploads data.
4. On the deployed USB station enter the operator's write token and choose **Enable cloud sync**. Keep this tab open. The key stays in memory until sync stops or the session closes. A success message such as “POST 201 · #42 verified” requires both a server receipt and a matching GET row. Compare the same sequence on a second screen. The USB sequence advances between uploads. Match the acknowledged number, not necessarily the newest USB number.
5. Export **Save evidence** before reloading or reconnecting. It downloads only matched rows with server timestamps and browser POST-to-GET durations. A JSON file alone cannot establish physical origin. Film the hardware changing alongside a live reading. The optional recorder uses a local camera and microphone with permission. It draws a diagram or camera, current USB data and the last confirmed receipt. Keep the tab visible, check audio, stop, save and close the camera. The app does not publish the video.
6. The USB and cloud pages each download their selected window as CSV. USB records include local samples even when a write fails. Cloud results include accepted records only. Times in CSV are UTC. The page displays Malaysia time (UTC+8).

## Wiring and calibration

![Signal directions and ECHO divider](docs/wiring.svg)

| Item | Connection and purpose |
| --- | --- |
| NodeMCU 1.0, ESP-12E | USB data and power, 115200 baud. Share GND with every module. |
| HC-SR04 | VCC to verified 5 V VU, TRIG from D5 (GPIO14), ECHO via divider to D6 (GPIO12). Non-contact measurement keeps the probe above the surface. |
| Rain plate and interface | 3V3, AO to A0, DO open. Relative wetness can reveal dripping or residual moisture. |
| Reflective IR module | 3V3, OUT to D1 (GPIO5). Low suggests an obstruction. Check reflectivity, alignment and ambient light. |
| Buzzer module | IO to D2 (GPIO4), 3V3 if rated. Use a suitable driver for incompatible current or voltage. A D2 command cannot confirm audible sound. |
| Bench hardware | Data cable, breadboard, leads, 1% 2.2 kΩ and 3.3 kΩ resistors, dry rigid mount, ruler and shallow tray or flat reflector. |

Disconnect power before wiring. Connect ECHO through **2.2 kΩ** to the D6 junction and **3.3 kΩ** from that junction to GND. At 5 V the junction is nominally 3.0 V. Never drive D6 directly with the 5 V output. Check the board's A0 input range. The bare ESP8266 ADC accepts only 1 V, so additional attenuation may be needed. Check the buzzer input for a 5 V pull-up. Keep the electronics and non-waterproof transducers dry. Leave at least 2 cm to the target.

Measure H from the probe face to the dry reference bottom. Collect at least ten dry and ten consistently wetted ADC readings, confirm that wet values decrease and use representative endpoints. Stock values are 500 mm and 1023/300, not field measurements. Verify a reported 1024 against raw ADC behaviour before using it. Change HEIGHT_MM, DRY_ADC and WET_ADC in **diagnostics/DrainWatchUSB/DrainWatchUSB.ino** for USB or **firmware/DrainWatch/options.h** for direct Wi-Fi. Rebuild and upload that sketch. The optional height input on the raw monitor only estimates missing data and cannot change the device decision.

For pulse testing choose D2 pulse, listen during the 1.8 s trial and save only the confirmed mode. The USB sketch defaults to a 2 kHz pulse unless a previous selection is in EEPROM. Steady low and high are alternative test modes. A short reset chirp proves only startup output. A recorded trial should establish audible onset, manual silence and re-arm. The separate Wi-Fi sketch uses a 2 kHz alarm with ACTIVE_LOW selecting its idle level.

## Build and deploy a separate installation

The existing station does not require a new deployment. One deployment represents one station. Use a unique Worker name and your own secret for a separate installation.

| Requirement | Version or scope |
| --- | --- |
| Worker | Node.js 24 LTS, npm, Wrangler 4.177.0 pinned in package-lock.json, Cloudflare Workers, workers.dev and SQLite-backed Durable Objects |
| Board | PlatformIO Core 6.x, espressif8266 4.2.1, nodemcuv2, Arduino core 3.1.2. EEPROM, Wi-Fi and BearSSL come with the platform. Install CH340 or CP210x driver if needed. |
| Build tools | Python 3.10+ for scripts, g++ with C++17 for tests. Use Linux, macOS or WSL for browser tests with Python Playwright, Chromium and optional ffprobe. |
| Optional installer build | Node.js 24, esbuild 0.28.2 and esptool-js 0.8.0. See diagnostics/installer/package-lock.json. |

From the directory containing wrangler.jsonc, check the target account, quotas and Worker name. Register a workers.dev subdomain if prompted. The migration binds STATION automatically. No separate D1 setup is needed.

```sh
npm ci
python3 tools/build_web.py --check
npm test
npx wrangler deploy --dry-run
npx wrangler login
npm run deploy
```

For a USB gateway generate a private random token locally with a password manager or the command below. Paste it into the secret prompt and keep a private copy. Do not put it in source, a URL, a recording or a report.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
npx wrangler secret put WRITE_TOKEN
pio run -d diagnostics
```

For a customised USB build, upload with `pio run -d diagnostics -t upload`. Then use /DrainWatch.html on the new workers.dev origin. Static files alone have no relay. For local development, `npm run dev` serves localhost:8787. Local writes require a separate test-only WRITE_TOKEN in an ignored .dev.vars file.

**Alternative standalone Wi-Fi sender.** Use one sender at a time. Run `python3 tools/setup.py` on a private terminal. It writes a new ignored secrets.h with a 2.4 GHz SSID, password, hostname and generated token. Set that token on the matching Worker with `npx wrangler secret put WRITE_TOKEN`. This replaces any previous writer token on that Worker. Run `pio run -t upload` and `pio device monitor -b 115200`. Verify time synchronisation, TLS and POST 201. Check two fresh timestamps with `python3 tools/verify.py https://YOUR-WORKER.YOUR-SUBDOMAIN.workers.dev`. The direct build has no serial mute or browser read-back. Without secrets.h it runs serial-only. Never publish network firmware images containing secrets.

## Decision rules and cloud contract

Three pings are separated by at least 65 ms. USB rejects echoes outside 20–4000 mm before taking the median with zero sentinels. It checks the median against H + 20 mm. Direct Wi-Fi instead applies the mount bound to each ping before the median. Two surviving pings select the smaller gap. A0 is averaged over three samples, while two low D1 votes indicate possible blockage.

Depth in mm is max(0, H − gap). Wetness is rounded and clamped to 0–100% from 100 × (dry − ADC)/(dry − wet). Values at or above 15% set the wet flag. Wetness cannot measure mm of rain per hour. Conditions are evaluated in priority order.

| State | Condition | Local command |
| --- | --- | --- |
| SENSOR_FAULT | Invalid or missing range | Retain risk and silence |
| FLOOD_CRITICAL | Depth ≥70% of H or still ≥64% after critical | Alarm unless muted |
| WARNING | Depth ≥40% of H or wet and obstructed together | Off |
| WATCH | Wet or obstructed | Off |
| NORMAL | Remaining valid samples | Off |

**Silence alarm** sends DW:MUTE through the USB port. A muted incident retains alarm=true with muted=true. A valid recovery below 64% clears the mute before a new event. Reset clears silence too. At H=50 cm, use a 15 cm gap to exercise onset, 18 cm to check retention and 19 cm for release. Use a flat reflector for a dry test and identify it in the video.

A USB sample arrives about every second. The gateway normally posts every 15 s and uses a 4 s minimum on state, wetness flag, obstruction or silence changes and retries. The Wi-Fi loop targets 2 s with 15 s minimum uploads and 4 s on status changes or retries. Synchronous HTTPS and NTP can affect timing. Neither path replays a backlog. Short events can be missed by the cloud. Keep each demonstration condition stable through a verified receipt.

POST /api/readings accepts application/json with a Bearer WRITE_TOKEN. One example of a test record follows.

```json
{"seq":1,"height_cm":50.0,"distance_cm":43.9,"water_level_cm":6.1,"rain_adc":1023,"rain_intensity":0,"is_raining":false,"drain_blocked":false,"alarm":false,"muted":false,"status":"NORMAL"}
```

The Worker checks the field list, types, ranges, depth identity, wetness flag, feasible hysteresis band and state. It cannot verify physical origin or reconstruct each intermediate transition. Fields use 0.1 cm resolution. The muted flag is optional. USB v3.1 can retain an out-of-mount echo locally for diagnosis. The gateway normalises that fault to null distance and depth. Only allowlisted fields are forwarded.

An accepted write returns HTTP 201 and ts in UTC milliseconds. GET /api/readings?limit=120 is public. It returns oldest-first rows, peak_cm, faults, early_samples, critical_samples, muted_samples and server_ms. Early samples are wet, obstructed observations below the 40% depth warning. Count them as readings, never as distinct incidents. The newest 5,760 rows are retained, roughly one day at 15 s spacing. Download evidence promptly. Sequence numbers restart at boot. Identify a row by receipt time, sequence and fields together. API history polls every 5 s. Gaps over 45 s in the cloud or 12 s on USB, invalid depths, resets and mount changes interrupt the line.

![Explicit simulation with the extra inlet cue below the depth warning](docs/dashboard.png)

## Reproducible checks and code map

- src/worker.js implements the Worker and SQLite storage. src/telemetry.js defines validation and window statistics shared with the pages.
- web/ contains the HTML template, CSS, station, view, cloud and local recording scripts. Run `python3 tools/build_web.py` after changes. Commit the two generated public pages too.
- tests/logic.cpp exercises Wi-Fi decision code. tests/usb.cpp runs the actual USB sketch using tests/host stubs. tests/api.test.js checks the local Worker, rejection paths, analytics and threshold boundaries with stock calibration.
- Run `python3 -m pip install playwright`, `python3 -m playwright install chromium` and `python3 tests/browser.py` for an isolated localhost test using virtual serial, camera and microphone inputs. Set CHROMIUM to a local Chromium binary if necessary. The script shortens the upload cooldown only inside its test tab. Do not use these fixtures as field evidence.
- To rebuild the optional installer, build diagnostics first and run the following from the repository root. The assembler uses public/usb.html, bundles loader notices and embeds only the USB image in public/Flash.html.

```sh
pio run -d diagnostics
cd diagnostics/installer
npm ci
npx esbuild entry.js --bundle --format=iife --target=chrome110 --minify --outfile=bundle.js
python3 assemble.py . ../.pio/build/nodemcuv2/firmware.bin
```

## Troubleshooting and limits

- No readings: release the serial port, check cable and baud, then inspect the raw monitor. For repeated echo faults check divider orientation, common ground, alignment, dry reference and the 2 cm blind zone.
- HTTP 401 means the key was rejected, 503 can indicate an unset secret and 422 means a field or state is inconsistent. If a receipt cannot be read back, inspect the latest API rows. Cloud sync stops on disconnect. The time since the last receipt does not measure sensor latency.
- Direct Wi-Fi failures can reflect an incompatible access point, captive portal, incorrect time or certificate chain. Keep certificate verification enabled. Trust anchors in roots.h come from Debian ca-certificates (GTS and ISRG).
- The site reads publicly. Do not transmit identities or precise addresses. Protect private files, revoke a compromised token and manage retention after assessment. A field deployment needs weather protection, reliable power, local thresholds and independent inspection.
- The SDG 11.5 use case is earlier inspection and pedestrian risk management. A controlled trial should compare times and false alerts against existing patrols. The teaching model cannot demonstrate citywide loss reduction. See [UN Goal 11](https://sdgs.un.org/goals/goal11).

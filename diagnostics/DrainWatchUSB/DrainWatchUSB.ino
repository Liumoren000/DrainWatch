// USB-only diagnostics for NodeMCU 1.0 ESP-12E. Serial 115200, one JSON line per second.
// Use a voltage divider from the 5 V HC-SR04 ECHO to D6. All grounds must be common.
// Bench defaults: measure height and dry/wet plate readings before relying on depth or alerts.
#include <Arduino.h>
#include <EEPROM.h>

constexpr int HEIGHT_MM = 500;   // probe to dry bottom, in mm
constexpr int DRY_ADC = 1023, WET_ADC = 300;

constexpr int TRIG_PIN = D5, ECHO_PIN = D6, IR_PIN = D1, BUZZER_PIN = D2;
static_assert(HEIGHT_MM >= 100 && HEIGHT_MM <= 3500, "Check HEIGHT_MM");
static_assert(DRY_ADC <= 1024 && WET_ADC >= 0 && WET_ADC < DRY_ADC, "Check plate calibration");
bool sounding = false;
// Mute only this alarm without clearing the risk state.
bool muted = false;
uint32_t sequenceNumber = 0;

// L = active low, H = active high, P = passive module (square wave).
char mode = 'P', trial = '-';
uint32_t trialStart = 0;
const char *output = "OFF";

void drive(char m, bool on) {
  static int last = -1;
  int signal = (m=='P' && on) ? 2 : ((m=='L') ? !on : on);
  if (signal == last) return;
  if (last==2) noTone(BUZZER_PIN);
  if (signal==2) tone(BUZZER_PIN,2000);
  else digitalWrite(BUZZER_PIN,signal ? HIGH : LOW);
  output = signal==2 ? "2kHz" : signal ? "HIGH" : "LOW";
  last = signal;
}

bool knownMode(char c) { return c=='L' || c=='H' || c=='P'; }
// A bench trial owns D2 for at most one short cycle. The sensor decision
// keeps updating independently, even if the USB cable is disconnected.
const uint32_t QUIET_MS=500, PLAY_MS=1800;
void refreshOutput() {
  const uint32_t age=millis()-trialStart;
  if (trial!='-' && age>=QUIET_MS*2+PLAY_MS) {
    trial='-';
    Serial.println("DW:DONE");
  }
  if (trial!='-') drive(trial,age>=QUIET_MS && age<QUIET_MS+PLAY_MS);
  else drive(mode,sounding && !muted);
}

void handleCommands() {
  static char cmd[24];
  static uint8_t n=0;
  for(int i=0;i<64 && Serial.available();i++){
    int c=Serial.read();
    if (c=='\r') continue;
    if (c!='\n') {
      if(n<sizeof(cmd)-1) cmd[n++]=(char)c;
      continue;
    }
    cmd[n]='\0';
    if (n==7 && !strcmp(cmd,"DW:MUTE")) {
      trial='-';
      muted=sounding;
      refreshOutput();
      Serial.println(muted ? "DW:MUTED" : "DW:IDLE");
    } else if (n==9 && knownMode(cmd[8])) {
      if (!strncmp(cmd,"DW:TEST:",8)) {
        if(trial!='-') Serial.println("DW:BUSY");
        else {
          trial=cmd[8]; trialStart=millis(); refreshOutput();
          Serial.printf("DW:TESTING:%c\n",trial);
        }
      } else if (!strncmp(cmd,"DW:SAVE:",8)) {
        trial='-';
        EEPROM.write(0,0x44); EEPROM.write(1,0x57);
        EEPROM.write(2,cmd[8]); EEPROM.write(3,cmd[8]^0xff);
        if (EEPROM.commit()) {
          mode=cmd[8]; refreshOutput();
          Serial.printf("DW:SAVED:%c\n", mode);
        } else Serial.println("DW:ERROR");
      }
    }
    n=0;
  }
  refreshOutput();
}
const char *jsonBool(bool x) { return x ? "true" : "false"; }
void printCm(int mm) {
  if (mm < 0) Serial.print("null");
  else Serial.printf("%d.%d", mm/10, mm%10);
}
void setup() {
  Serial.begin(115200);
  pinMode(TRIG_PIN, OUTPUT);
  digitalWrite(TRIG_PIN, LOW);
  pinMode(ECHO_PIN, INPUT);
  pinMode(IR_PIN, INPUT);
  pinMode(BUZZER_PIN, OUTPUT);
  EEPROM.begin(4);
  char saved=EEPROM.read(2);
  if(EEPROM.read(0)==0x44 && EEPROM.read(1)==0x57 &&
     knownMode(saved) && EEPROM.read(3)==(saved^0xff)) mode=saved;
  drive(mode,false);
  Serial.println("\nDrainWatchUSB v3.1 | D5 D6 A0 D1 D2 | 115200");
  drive(mode,true); delay(100); drive(mode,false);
}
void loop() {
  const uint32_t start = millis();
  int adcSum = 0, lowVotes = 0, gaps[3] = {};
  for (int i=0; i<3; i++) {
    digitalWrite(TRIG_PIN,LOW); delayMicroseconds(2);
    digitalWrite(TRIG_PIN,HIGH); delayMicroseconds(10);
    digitalWrite(TRIG_PIN,LOW);
    unsigned long us = pulseIn(ECHO_PIN,HIGH,25000UL);
    int mm = (us*343UL+1000)/2000;
    gaps[i] = (mm>=20 && mm<=4000) ? mm : 0;
    adcSum += analogRead(A0);
    lowVotes += (digitalRead(IR_PIN)==LOW);
    for (int iWait=0;iWait<13;iWait++) { handleCommands(); delay(5); }
  }
  int gap = gaps[0]+gaps[1]+gaps[2] - min(gaps[0],min(gaps[1],gaps[2]))
            - max(gaps[0],max(gaps[1],gaps[2]));
  const bool blocked = lowVotes>=2;
  const int adc = (adcSum+1)/3;
  const int span = DRY_ADC-WET_ADC;
  int rain = ((DRY_ADC-adc)*100+span/2)/span;
  rain = constrain(rain,0,100);
  const bool wet = rain>=15;
  const bool valid = gap>0 && gap<=HEIGHT_MM+20;
  const int level = valid ? max(0,HEIGHT_MM-gap) : -1;
  // A failed echo never prevents the rain and IR values from being printed.
  const bool retained = !valid && sounding;
  const bool critical = valid && level*100 >= HEIGHT_MM*(sounding ? 64 : 70);
  sounding = critical || retained;
  if (!sounding) muted=false;
  refreshOutput();
  const char *status = !valid ? "SENSOR_FAULT" : critical ? "FLOOD_CRITICAL" :
      (level*100>=HEIGHT_MM*40 || (wet && blocked)) ? "WARNING" :
      (wet || blocked) ? "WATCH" : "NORMAL";
  Serial.printf("{\"usb_version\":3,\"buzzer_mode\":\"%c\",\"d2_drive\":\"%s\",\"test_mode\":\"%c\",",mode,output,trial);
  Serial.printf("\"seq\":%lu,\"height_cm\":", (unsigned long)++sequenceNumber);
  printCm(HEIGHT_MM);
  Serial.print(",\"distance_cm\":"); printCm(gap ? gap : -1);
  Serial.print(",\"water_level_cm\":"); printCm(level);
  Serial.printf(",\"rain_adc\":%d,\"rain_intensity\":%d,\"is_raining\":%s",adc,rain,jsonBool(wet));
  Serial.printf(",\"ir_raw\":%d,\"drain_blocked\":%s",blocked?0:1,jsonBool(blocked));
  Serial.printf(",\"muted\":%s",jsonBool(muted));
  Serial.printf(",\"alarm\":%s,\"status\":\"%s\"}\n",jsonBool(sounding),status);
  while ((uint32_t)(millis()-start)<1000) { handleCommands(); delay(5); }
}

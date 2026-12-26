#pragma once
#include "options.h"
#include <stdio.h>
#include <stdint.h>

// Pure logic shared by the ESP8266 and native regression tests.
struct Reading {
  int gap, level, adc, rain;
  bool wet, blocked, alarm;
  const char *state;
};

inline Reading evaluate(int gap, int adc, bool blocked, bool wasAlarming) {
  const bool valid = gap >= 20 && gap <= HEIGHT_MM + 20;
  const int level = valid ? (HEIGHT_MM > gap ? HEIGHT_MM-gap : 0) : -1;
  const int span = DRY_ADC-WET_ADC;
  int rain = ((DRY_ADC-adc)*100 + span/2)/span;
  rain = rain < 0 ? 0 : (rain > 100 ? 100 : rain);
  const bool wet = rain >= 15;
  // Keep a prior alarm through echo loss. Release only below 64%.
  const bool alarm = valid ? level*100 >= HEIGHT_MM*(wasAlarming ? 64 : 70) : wasAlarming;
  const char *state = !valid ? "SENSOR_FAULT" : alarm ? "FLOOD_CRITICAL" :
     (level*100 >= HEIGHT_MM*40 || (wet && blocked)) ? "WARNING" :
     (wet || blocked) ? "WATCH" : "NORMAL";
  return {valid ? gap : -1, level, adc, rain, wet, blocked, alarm, state};
}
inline const char *flag(bool b) { return b ? "true" : "false"; }
inline void cmText(char *out, int mm) {
  if (mm < 0) snprintf(out,12,"null");
  else snprintf(out,12,"%d.%d",mm/10,mm%10);
}
inline int encodeReading(char *out, size_t size, const Reading &r, uint32_t seq) {
  char gap[12], level[12], height[12];
  cmText(gap,r.gap); cmText(level,r.level); cmText(height,HEIGHT_MM);
  return snprintf(out,size,
    "{\"seq\":%lu,\"height_cm\":%s,\"distance_cm\":%s,\"water_level_cm\":%s,"
    "\"rain_adc\":%d,\"rain_intensity\":%d,\"is_raining\":%s,"
    "\"drain_blocked\":%s,\"alarm\":%s,\"status\":\"%s\"}",
    (unsigned long)seq,height,gap,level,r.adc,r.rain,flag(r.wet),flag(r.blocked),flag(r.alarm),r.state);
}

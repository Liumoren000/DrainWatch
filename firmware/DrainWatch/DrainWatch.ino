#include <Arduino.h>
#include <ESP8266WiFi.h>
#include <ESP8266HTTPClient.h>
#include <WiFiClientSecureBearSSL.h>
#include <time.h>
#include "logic.h"
#include "roots.h"

constexpr int TRIGGER = D5, ECHO = D6, IR = D1, BUZZER = D2;
constexpr bool ONLINE = sizeof(WIFI_NAME)>1 && sizeof(CLOUD_HOST)>1 && sizeof(WRITE_TOKEN)>=33;
uint32_t sequenceId=0, lastSample=0, lastAttempt=0;
bool alarmOn=false, pending=false;
String previous;
BearSSL::Session session;

void buzz(bool on) {
  static bool running=false;
  if(on&&!running)tone(BUZZER,2000);
  if(!on){if(running)noTone(BUZZER);digitalWrite(BUZZER,ACTIVE_LOW?HIGH:LOW);}
  running=on;
}

int pingMM() {
  digitalWrite(TRIGGER,LOW); delayMicroseconds(2);
  digitalWrite(TRIGGER,HIGH); delayMicroseconds(10);
  digitalWrite(TRIGGER,LOW);
  unsigned long us = pulseIn(ECHO,HIGH,25000UL);
  return (us*343UL+1000)/2000;
}

int medianOfThree(int a,int b,int c) {
  if (a>b) std::swap(a,b);
  if (b>c) std::swap(b,c);
  return max(a,b);
}

bool publishSample(const char *body) {
  static BearSSL::X509List trusted(ROOTS);
  BearSSL::WiFiClientSecure client;
  client.setTrustAnchors(&trusted);
  client.setSession(&session);
  client.setTimeout(5000);
  HTTPClient http;
  http.setTimeout(5000);
  if (!http.begin(client,String("https://")+CLOUD_HOST+"/api/readings")) return false;
  http.addHeader("Content-Type","application/json");
  http.addHeader("Authorization",String("Bearer ")+WRITE_TOKEN);
  int code=http.POST(String(body));
  Serial.printf("POST %d\n",code);
  if (code<0) Serial.println(http.errorToString(code));
  http.end();
  return code==201;
}

void setup() {
  Serial.begin(115200);
  pinMode(BUZZER,OUTPUT); buzz(false);
  pinMode(TRIGGER,OUTPUT); digitalWrite(TRIGGER,LOW);
  pinMode(ECHO,INPUT); pinMode(IR,INPUT);
  if (STARTUP_CHIRP) { buzz(true); delay(120); buzz(false); }
  WiFi.persistent(false);
  if (ONLINE) {
    WiFi.mode(WIFI_STA); WiFi.setAutoReconnect(true);
    WiFi.begin(WIFI_NAME,WIFI_PASSWORD);
    configTime(0,0,"pool.ntp.org","time.google.com");
  } else {
    WiFi.mode(WIFI_OFF);
    Serial.println("Serial mode. Configure secrets.h to publish.");
  }
}

void loop() {
  const uint32_t now=millis();
  if (now-lastSample<2000) { delay(10); return; }
  lastSample=now;
  int mm[3], sum=0, votes=0;
  for (int i=0;i<3;i++) {
    mm[i]=pingMM();
    if (mm[i]<20 || mm[i]>HEIGHT_MM+20) mm[i]=0;
    sum+=analogRead(A0);
    votes+=digitalRead(IR)==LOW;
    delay(65);
  }
  Reading r=evaluate(medianOfThree(mm[0],mm[1],mm[2]),(sum+1)/3,votes>=2,alarmOn);
  alarmOn=r.alarm; buzz(alarmOn);
  char payload[384];
  int n=encodeReading(payload,sizeof(payload),r,++sequenceId);
  if (n<0 || (size_t)n>=sizeof(payload)) return;
  Serial.println(payload);
  if (previous!=r.state) { previous=r.state; pending=true; }
  if (!ONLINE || WiFi.status()!=WL_CONNECTED || time(nullptr)<1700000000) return;
  // Send only current state. Never replay an old flood as a new one.
  if (lastAttempt && now-lastAttempt < (pending ? 4000UL : 15000UL)) return;
  lastAttempt=now;
  pending=!publishSample(payload);
}

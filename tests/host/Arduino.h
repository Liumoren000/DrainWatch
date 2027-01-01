// Minimal deterministic host shim, used only to run the production USB sketch in tests.
#pragma once
#include <algorithm>
#include <cassert>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <string>
using std::min;
using std::max;
constexpr int D5=14,D6=12,D1=5,D2=4,A0=17,LOW=0,HIGH=1,INPUT=0,OUTPUT=1;
uint32_t clockMs=0;
int echo[3]={0}, wetAdc=1023, irVotes=0, sampleIndex=0, toneHz=0, driveLevel=-1;
unsigned long millis(){return clockMs;}
void delay(unsigned long ms){clockMs+=ms;}
void delayMicroseconds(int){}
void pinMode(int,int){}
void digitalWrite(int pin,int state){if(pin==D2)driveLevel=state;}
void tone(int pin,int hz){assert(pin==D2);toneHz=hz;}
void noTone(int pin){assert(pin==D2);toneHz=0;}
unsigned long pulseIn(int pin,int high,unsigned long timeout){
  assert(pin==D6 && high==1 && timeout==25000 && sampleIndex<3);
  return (echo[sampleIndex]*2000UL+171)/343;
}
int analogRead(int pin){assert(pin==A0);return wetAdc;}
int digitalRead(int pin){assert(pin==D1);return sampleIndex++<irVotes?LOW:HIGH;}
int constrain(int x,int lo,int hi){return std::clamp(x,lo,hi);}
struct SerialStub {
  std::string in,out;
  void begin(int baud){assert(baud==115200);}
  int available(){return in.size();}
  int read(){auto c=in.front();in.erase(0,1);return c;}
  void print(const char *s){out+=s;}
  void println(const char *s){out+=s;out+='\n';}
  template<class... Args> void printf(const char *f,Args... args){
    char buf[1024];int len=std::snprintf(buf,sizeof(buf),f,args...);
    assert(len>=0&&len<(int)sizeof(buf));out+=buf;
  }
} Serial;

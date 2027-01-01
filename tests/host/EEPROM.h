#pragma once
struct EEPROMStub {
  unsigned char bytes[4]={255,255,255,255};
  void begin(int n){assert(n==4);}
  int read(int i){return bytes[i];}
  void write(int i,int v){bytes[i]=v;}
  bool commit(){return true;}
} EEPROM;

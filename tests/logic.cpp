#include "../firmware/DrainWatch/logic.h"
#include <cassert>
#include <cstring>
int main(){
  // Standard 500 mm profile. Each line is sent unmodified to the local Worker.
  bool alarm=false;
  unsigned seq=0;
  auto step=[&](int gap,int adc,bool ir,const char *status,bool sound) {
    auto r=evaluate(gap,adc,ir,alarm);
    assert(!strcmp(r.state,status) && r.alarm==sound);
    alarm=r.alarm;
    char body[384];
    int len=encodeReading(body,sizeof(body),r,++seq);
    assert(len>0 && len<(int)sizeof(body));
    puts(body);
    return r;
  };
  assert(step(439,1023,false,"NORMAL",false).level==61);
  step(439,1023,true,"WATCH",false);
  step(439,700,true,"WARNING",false);
  step(300,1023,false,"WARNING",false);
  assert(step(295,1023,false,"WARNING",false).level==205);
  step(151,300,true,"WARNING",false);
  step(150,300,true,"FLOOD_CRITICAL",true);
  step(180,800,false,"FLOOD_CRITICAL",true);
  step(0,800,false,"SENSOR_FAULT",true);
  step(181,800,false,"WARNING",false);
  step(521,1023,false,"SENSOR_FAULT",false);
  step(520,1023,false,"NORMAL",false);
  step(410,200,false,"WATCH",false);
}

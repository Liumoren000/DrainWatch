// Compile the unmodified USB sketch with synthetic peripherals. No board, network or microphone.
#include "../diagnostics/DrainWatchUSB/DrainWatchUSB.ino"
void command(const char *input,const char *expected){
  Serial.in=std::string(input)+"\n"; Serial.out.clear();handleCommands();
  assert(Serial.out==std::string(expected)+"\n");
}
void sample(int a,int b,int c,int adc,int lows,const char *state,bool risk,bool quiet=false){
  sampleIndex=0;echo[0]=a;echo[1]=b;echo[2]=c;wetAdc=adc;irVotes=lows;
  Serial.out.clear();loop();
  assert(Serial.out.find(std::string("\"status\":\"")+state+"\"")!=std::string::npos);
  assert(sampleIndex==3&&sounding==risk&&muted==quiet);
  assert(toneHz==(risk&&!quiet?2000:0));
  std::fputs(Serial.out.c_str(),stdout);
}
int main(){
  setup();assert(mode=='P'&&toneHz==0);
  command("DW:MUTE","DW:IDLE");
  command("DW:TEST:P","DW:TESTING:P");delay(500);handleCommands();assert(toneHz==2000);
  delay(1800);handleCommands();assert(toneHz==0);
  delay(500);handleCommands();assert(trial=='-');
  command("DW:SAVE:P","DW:SAVED:P");assert(EEPROM.read(2)=='P');
  sample(439,440,0,1024,1,"NORMAL",false);
  sample(320,320,320,531,0,"WATCH",false);
  sample(320,320,320,531,2,"WARNING",false);
  sample(300,300,300,1023,0,"WARNING",false);
  sample(151,151,151,1023,0,"WARNING",false);
  sample(150,150,150,1023,0,"FLOOD_CRITICAL",true);
  command("DW:MUTE","DW:MUTED");assert(toneHz==0);
  sample(180,180,180,1023,0,"FLOOD_CRITICAL",true,true);
  sample(0,0,150,1023,0,"SENSOR_FAULT",true,true);
  sample(521,521,521,1023,0,"SENSOR_FAULT",true,true);
  sample(181,181,181,1023,0,"WARNING",false);
  sample(150,150,150,1023,0,"FLOOD_CRITICAL",true);
  sample(0,0,0,1023,0,"SENSOR_FAULT",true);
  sample(400,400,400,1023,0,"NORMAL",false);
}

// Учебный стенд P01, ESP32 DevKit. USB Serial 115200.
// Три независимые кнопки с замыканием на GND имитируют дискретные входы.
// Это демонстратор протокола с учебными событиями.
#include <Arduino.h>

constexpr int lidarPin = 18;
constexpr int cameraPin = 19;
constexpr int smokePin = 21;
const char* site = "R1";

void reading(const char* id, const int pin) {
  const int value = digitalRead(pin) == LOW ? 1 : 0;
  Serial.printf("{\"site\":\"%s\",\"id\":\"%s\",\"value\":%d}\n", site, id, value);
}

void setup() {
  Serial.begin(115200);
  pinMode(lidarPin, INPUT_PULLUP);
  pinMode(cameraPin, INPUT_PULLUP);
  pinMode(smokePin, INPUT_PULLUP);
}

void loop() {
  reading("camera", cameraPin);
  reading("lidar", lidarPin);
  reading("smoke", smokePin);
  delay(500);
}

/* ESP32 BLE Remote Shutter for DSLR (Arduino)
   - Exposes a BLE service + characteristic.
   - Writing 0x01 triggers a short shutter pulse.
   - Writing 0x02 sets the output active (bulb press).
   - Writing 0x03 sets the output inactive (bulb release).

   IMPORTANT: Use an optocoupler or transistor to interface with camera shutter pins.
*/

#include <BLEDevice.h>
#include <BLEUtils.h>
#include <BLEServer.h>

#define SHUTTER_PIN 27            // change to the GPIO you want to use
#define SHUTTER_ACTIVE_LEVEL LOW  // set LOW or HIGH depending on your switching circuit
#define PULSE_MS 100              // pulse width for single-shot in milliseconds

// UUIDs (change if you want)
#define SERVICE_UUID        "6E400001-B5A3-F393-E0A9-E50E24DCCA9E"
#define CHAR_UUID           "6E400003-B5A3-F393-E0A9-E50E24DCCA9E"

BLECharacteristic *pCharacteristic;
BLEServer *pServer;
bool deviceConnected = false;

class MyServerCallbacks: public BLEServerCallbacks {
  void onConnect(BLEServer* pServer) {
    deviceConnected = true;
    Serial.println("connected");
  }
  void onDisconnect(BLEServer* pServer) {
    deviceConnected = false;
    Serial.println("disconnected");
    // restart advertising so new connections are possible
    pServer->getAdvertising()->start();
  }
};

class MyCharCallbacks: public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *pChar) {
    String value = pChar->getValue();
    if (value.length() < 1) return;

    uint8_t cmd = (uint8_t)value[0];

    if (cmd == 0x01) {
      Serial.println("pulse");
      // Single-shot: pulse
      digitalWrite(SHUTTER_PIN, !SHUTTER_ACTIVE_LEVEL);
      delay(PULSE_MS);
      digitalWrite(SHUTTER_PIN, SHUTTER_ACTIVE_LEVEL);
    } else if (cmd == 0x02) {
      Serial.println("activate");
      // Bulb press (activate)
      digitalWrite(SHUTTER_PIN, !SHUTTER_ACTIVE_LEVEL);
    } else if (cmd == 0x03) {
      // Bulb release (deactivate)
      Serial.println("deactivate");
      digitalWrite(SHUTTER_PIN, SHUTTER_ACTIVE_LEVEL);
    } else {
      Serial.println("unknown");
      // unknown command - ignore or treat as pulse
      digitalWrite(SHUTTER_PIN, !SHUTTER_ACTIVE_LEVEL);
      delay(PULSE_MS);
      digitalWrite(SHUTTER_PIN, SHUTTER_ACTIVE_LEVEL);
    }
  }
};

void setup() {
  Serial.begin(115200);
  pinMode(SHUTTER_PIN, OUTPUT);
  // ensure inactive state
  digitalWrite(SHUTTER_PIN, SHUTTER_ACTIVE_LEVEL);

  BLEDevice::init("ESP32_Shutter"); // device name shown to browser
  pServer = BLEDevice::createServer();
  pServer->setCallbacks(new MyServerCallbacks());

  BLEService *pService = pServer->createService(SERVICE_UUID);
  pCharacteristic = pService->createCharacteristic(
                      CHAR_UUID,
                      BLECharacteristic::PROPERTY_WRITE
                    );

  pCharacteristic->setCallbacks(new MyCharCallbacks());
  pService->start();

  // Advertise the service UUID
  BLEAdvertising *pAdvertising = BLEDevice::getAdvertising();
  pAdvertising->addServiceUUID(SERVICE_UUID);
  pAdvertising->setScanResponse(true);
  pAdvertising->start();

  Serial.println("BLE Shutter ready, advertising...");
}

void loop() {
  // nothing here - everything is interrupt driven by BLE callbacks
  delay(1000);
}

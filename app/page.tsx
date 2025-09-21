"use client";

import { useState, useRef } from "react";

// Web Bluetooth type declarations
declare global {
  interface Navigator {
    bluetooth: Bluetooth;
  }
  
  interface Bluetooth {
    requestDevice(options?: RequestDeviceOptions): Promise<BluetoothDevice>;
  }
  
  interface RequestDeviceOptions {
    filters?: BluetoothLEScanFilter[];
    optionalServices?: BluetoothServiceUUID[];
    acceptAllDevices?: boolean;
  }
  
  interface BluetoothLEScanFilter {
    namePrefix?: string;
    services?: BluetoothServiceUUID[];
  }
  
  type BluetoothServiceUUID = string;
  
  interface BluetoothDevice extends EventTarget {
    id: string;
    name?: string;
    gatt?: BluetoothRemoteGATTServer;
    addEventListener(type: "gattserverdisconnected", listener: () => void): void;
  }
  
  interface BluetoothRemoteGATTServer {
    device: BluetoothDevice;
    connected: boolean;
    connect(): Promise<BluetoothRemoteGATTServer>;
    disconnect(): void;
    getPrimaryService(service: BluetoothServiceUUID): Promise<BluetoothRemoteGATTService>;
  }
  
  interface BluetoothRemoteGATTService {
    device: BluetoothDevice;
    uuid: string;
    isPrimary: boolean;
    getCharacteristic(characteristic: BluetoothServiceUUID): Promise<BluetoothRemoteGATTCharacteristic>;
  }
  
  interface BluetoothRemoteGATTCharacteristic {
    service: BluetoothRemoteGATTService;
    uuid: string;
    writeValue(value: BufferSource): Promise<void>;
  }
}

const SERVICE_UUID = "6E400001-B5A3-F393-E0A9-E50E24DCCA9E".toLocaleLowerCase();
const CHAR_UUID = "6E400003-B5A3-F393-E0A9-E50E24DCCA9E".toLocaleLowerCase();

export default function Home() {
  const [connected, setConnected] = useState<boolean>(false);
  const [deviceName, setDeviceName] = useState<string | null>(null);
  const [isBulbDown, setIsBulbDown] = useState<boolean>(false);
  const bleCharRef = useRef<BluetoothRemoteGATTCharacteristic | null>(null);
  const deviceRef = useRef<BluetoothDevice | null>(null);

  async function connectBle(): Promise<void> {
    try {
      const opts: RequestDeviceOptions = {
        filters: [{ namePrefix: "ESP32" }], // This will match "ESP32_Shutter"
        optionalServices: [SERVICE_UUID]
      };
      // If filter fails on some browsers, you can use acceptAllDevices: true
      console.log("Requesting BLE device with options:", opts);
      const device = await navigator.bluetooth.requestDevice(opts);
      console.log("Found device:", device.name, device.id);
      deviceRef.current = device;
      setDeviceName(device.name || "unknown");

      if (!device.gatt) {
        throw new Error("Device doesn't support GATT");
      }

      console.log("Connecting to GATT server...");
      const server = await device.gatt.connect();
      console.log("Connected to GATT server");
      
      console.log("Getting service:", SERVICE_UUID);
      const service = await server.getPrimaryService(SERVICE_UUID);
      console.log("Got service:", service.uuid);
      
      console.log("Getting characteristic:", CHAR_UUID);
      const char = await service.getCharacteristic(CHAR_UUID);
      console.log("Got characteristic:", char.uuid);
      bleCharRef.current = char;

      setConnected(true);

      device.addEventListener("gattserverdisconnected", () => {
        console.log("GATT server disconnected");
        setConnected(false);
      });
    } catch (err) {
      console.error("BLE connect error:", err);
      const errorMessage = err instanceof Error ? err.message : "Unknown error";
      alert("Connection failed: " + errorMessage);
      setConnected(false);
    }
  }

  async function disconnectBle(): Promise<void> {
    try {
      const device = deviceRef.current;
      if (device && device.gatt && device.gatt.connected) {
        device.gatt.disconnect();
      }
      setConnected(false);
      setDeviceName(null);
      bleCharRef.current = null;
      deviceRef.current = null;
    } catch (err) {
      console.error("disconnect err", err);
    }
  }

  async function sendCommand(byteValue: number): Promise<void> {
    try {
      const char = bleCharRef.current;
      if (!char) throw new Error("Not connected or characteristic not found");
      
      // Check if device is still connected before sending command
      const device = deviceRef.current;
      if (!device || !device.gatt || !device.gatt.connected) {
        throw new Error("Device is not connected");
      }
      
      console.log(`Sending command: 0x${byteValue.toString(16).padStart(2, '0')}`);
      const data = new Uint8Array([byteValue]);
      await char.writeValue(data);
      console.log("Command sent successfully");
    } catch (err) {
      console.error("write error", err);
      const errorMessage = err instanceof Error ? err.message : "Unknown error";
      alert("Write failed: " + errorMessage);
      
      // If we get a GATT error, the connection might be lost
      if (errorMessage.includes("GATT") || errorMessage.includes("Not supported")) {
        console.log("GATT error detected, marking as disconnected");
        setConnected(false);
      }
    }
  }

  async function singleShot(): Promise<void> {
    console.log("Single shot triggered");
    await sendCommand(0x01);
  }

  async function bulbPress(): Promise<void> {
    if (!connected) return;
    console.log("Bulb press triggered");
    await sendCommand(0x02);
    setIsBulbDown(true);
  }

  async function bulbRelease(): Promise<void> {
    if (!connected || !isBulbDown) return;
    
    console.log("Bulb release triggered");
    // Add a small delay to prevent rapid consecutive commands
    await new Promise(resolve => setTimeout(resolve, 100));
    
    try {
      await sendCommand(0x03);
      setIsBulbDown(false);
    } catch (err) {
      // Even if the release command fails, update the UI state
      console.log("Bulb release failed, but updating UI state");
      setIsBulbDown(false);
      throw err;
    }
  }

  return (
    <div style={{ fontFamily: "system-ui, Arial", padding: 24 }}>
      <h1>ESP32 BLE DSLR Shutter</h1>

      <div style={{ marginBottom: 12 }}>
        <strong>Connection:</strong>{" "}
        {connected ? (
          <>
            <span style={{ color: "green" }}>Connected</span> <em>({deviceName})</em>
            <button style={{ marginLeft: 8 }} onClick={disconnectBle}>Disconnect</button>
          </>
        ) : (
          <>
            <span style={{ color: "red" }}>Disconnected</span>
            <button style={{ marginLeft: 8 }} onClick={connectBle}>Connect</button>
          </>
        )}
      </div>

      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <button onClick={singleShot} disabled={!connected} style={{ padding: "12px 18px", fontSize: 16 }}>
          Shutter (Single)
        </button>

        <div>
          <button
            onPointerDown={async (e) => { 
              e.preventDefault();
              if (connected && !isBulbDown) {
                try {
                  await bulbPress();
                } catch (err) {
                  console.error("Bulb press failed:", err);
                }
              }
            }}
            onPointerUp={async (e) => { 
              e.preventDefault();
              if (connected && isBulbDown) {
                try {
                  await bulbRelease();
                } catch (err) {
                  console.error("Bulb release failed:", err);
                }
              }
            }}
            onTouchStart={async (e) => { 
              e.preventDefault();
              if (connected && !isBulbDown) {
                try {
                  await bulbPress();
                } catch (err) {
                  console.error("Bulb press failed:", err);
                }
              }
            }}
            onTouchEnd={async (e) => { 
              e.preventDefault();
              if (connected && isBulbDown) {
                try {
                  await bulbRelease();
                } catch (err) {
                  console.error("Bulb release failed:", err);
                }
              }
            }}
            disabled={!connected}
            style={{
              padding: "10px 16px",
              background: isBulbDown ? "#ddd" : "#fff"
            }}
          >
            Hold for Bulb
          </button>
          <div style={{ fontSize: 12, color: "#555", marginTop: 6 }}>
            Press and hold to open shutter (send 0x02), release to close (send 0x03).
          </div>
        </div>
      </div>

      <div style={{ marginTop: 18, color: "#444", fontSize: 13 }}>
        <strong>Notes:</strong>
        <ul>
          <li>Web Bluetooth requires HTTPS or localhost.</li>
          <li>If the device doesn't appear, try using `acceptAllDevices: true` in the code temporarily.</li>
          <li>Make sure the ESP32 is advertising and within range.</li>
        </ul>
      </div>
    </div>
  );
}

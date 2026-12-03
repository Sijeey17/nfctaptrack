
import { useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

// Fix Leaflet's default marker icons in Next.js
const markerIcon = new L.Icon({
  iconUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png",
  iconRetinaUrl:
    "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png",
  shadowUrl:
    "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png",
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

function MapUpdater({ scans }) {
  const map = useMap();

  // Fit the map to all available scan locations
  if (scans.length > 0) {
    const bounds = scans.map((scan) => [
      Number(scan.latitude),
      Number(scan.longitude),
    ]);

    map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
  }

  return null;
}

export default function ScanMap({ scans = [] }) {
  const [mapReady, setMapReady] = useState(false);

  const validScans = scans.filter(
    (scan) =>
      scan.location_status === "shared" &&
      Number.isFinite(Number(scan.latitude)) &&
      Number.isFinite(Number(scan.longitude))
  );

  return (
    <div className="scan-map-wrapper">
      <div className="scan-map-heading">
        <div>
          <h3>GPS Scan Locations</h3>
          <p>Locations shared by visitors when scanning NFC tags.</p>
        </div>

        <span className="scan-map-count">
          {validScans.length} locations
        </span>
      </div>

      {validScans.length === 0 ? (
        <div className="scan-map-empty">
          <span>📍</span>
          <h3>No GPS locations yet</h3>
          <p>Shared scan locations will appear here.</p>
        </div>
      ) : (
        <MapContainer
          center={[
            Number(validScans[0].latitude),
            Number(validScans[0].longitude),
          ]}
          zoom={13}
          scrollWheelZoom={true}
          style={{ height: "420px", width: "100%" }}
          whenReady={() => setMapReady(true)}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          {mapReady && <MapUpdater scans={validScans} />}

          {validScans.map((scan) => (
            <Marker
              key={scan.id}
              position={[
                Number(scan.latitude),
                Number(scan.longitude),
              ]}
              icon={markerIcon}
            >
              <Popup>
                <div style={{ minWidth: "180px" }}>
                  <strong>{scan.item_name}</strong>
                  <p style={{ margin: "6px 0" }}>
                    Item Code: {scan.item_code}
                  </p>
                  <p style={{ margin: "6px 0" }}>
                    Scanned:{" "}
                    {new Date(scan.scanned_at).toLocaleString()}
                  </p>
                  {scan.accuracy_meters != null && (
                    <p style={{ margin: "6px 0" }}>
                      Accuracy: ±
                      {Number(scan.accuracy_meters).toFixed(1)} meters
                    </p>
                  )}
                </div>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      )}
    </div>
  );
}

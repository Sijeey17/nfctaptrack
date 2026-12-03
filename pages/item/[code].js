
import { useRouter } from "next/router";
import { useEffect, useRef, useState } from "react";
import supabase from "../../lib/supabase";

export default function ItemPage() {
  const [locationToken, setLocationToken] = useState(null);
  const router = useRouter();
  const { code } = router.query;

  const [item, setItem] = useState(null);
  const [loading, setLoading] = useState(true);

  // NFC scan states
  const [scanId, setScanId] = useState(null);
  const [scanMessage, setScanMessage] = useState(
    "Recording your scan..."
  );

  // GPS states
  const [sharingLocation, setSharingLocation] = useState(false);
  const [locationStatus, setLocationStatus] = useState("not_shared");
  const [locationMessage, setLocationMessage] = useState(
    "Your location will only be shared if you choose to allow it."
  );

  // Prevent duplicate scan requests
  const scanStartedFor = useRef(null);

  useEffect(() => {
    if (!router.isReady || !code) return;

    //let cancelled = false;

    async function loadItem() {
      setLoading(true);
      setItem(null);
      setScanId(null);
      setLocationToken(null);
      setScanMessage("Recording your scan...");
      setLocationStatus("not_shared");
      setLocationMessage(
        "Your location will only be shared if you choose to allow it."
      );

      const { data, error } = await supabase
        .from("Items_Table")
        .select("*")
        .eq("item_code", code)
        .maybeSingle();

      //if (cancelled) return;

      if (error || !data) {
        console.error("Item loading error:", error);
        setLoading(false);
        return;
      }

      setItem(data);
      setLoading(false);

      // Record the scan immediately, without waiting for GPS permission.
      if (scanStartedFor.current === code) return;
      scanStartedFor.current = code;

      try {
        const response = await fetch("/api/nfc-scan", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            item_code: data.item_code,
          }),
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(result.message || "Unable to record scan.");
        }

        if (!cancelled) {
          setScanId(result.scan_id);
          setLocationToken(result.location_token);
          setScanMessage("Your scan has been recorded successfully.");
        }
      } catch (error) {
        console.error("NFC scan error:", error);

        if (!cancelled) {
          setScanMessage(
            "We couldn't record your scan. Please try refreshing the page."
          );
        }

        scanStartedFor.current = null;
      }
    }

    loadItem();

    // return () => {
    //   cancelled = true;
    // };
  }, [router.isReady, code]);

  // Save the visitor's location to the scan record.
  // This endpoint will be implemented in Step 5.
  async function saveLocation(scan_id, payload) {
  const response = await fetch("/api/nfc-location", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      scan_id,
      location_token: locationToken,
      ...payload,
    }),
  });

  const result = await response.json();

  if (!response.ok || !result.success) {
    throw new Error(result.message || "Unable to save location.");
  }

  return result;
}

  // Request GPS only after the visitor presses the button.
  function shareLocation() {
    if (!scanId) {
      setLocationMessage(
        "Please wait until your scan has been recorded."
      );
      return;
    }

    if (!navigator.geolocation) {
      setLocationStatus("unavailable");
      setLocationMessage(
        "Location services are not supported by this browser."
      );

      saveLocation(scanId, {
        location_status: "unavailable",
      }).catch(console.error);

      return;
    }

    setSharingLocation(true);
    setLocationMessage("Waiting for location permission...");

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const latitude = position.coords.latitude;
        const longitude = position.coords.longitude;
        const accuracy = position.coords.accuracy;

        try {
          await saveLocation(scanId, {
            latitude,
            longitude,
            accuracy_meters: accuracy,
            location_status: "shared",
          });

          setLocationStatus("shared");
          setLocationMessage(
            "Thank you! Your location has been shared successfully."
          );
        } catch (error) {
          console.error("GPS save error:", error);
          setLocationMessage(
            "We received your location, but couldn't save it. Please try again."
          );
        } finally {
          setSharingLocation(false);
        }
      },
      async (error) => {
        let status = "unavailable";
        let message =
          "Your location couldn't be retrieved. Your scan is still recorded.";

        if (error.code === 1) {
          status = "denied";
          message =
            "Location permission was declined. No location was saved, but your scan is recorded.";
        } else if (error.code === 3) {
          status = "timeout";
          message =
            "The location request timed out. Your scan is still recorded.";
        }

        setLocationStatus(status);
        setLocationMessage(message);

        try {
          await saveLocation(scanId, {
            location_status: status,
          });
        } catch (saveError) {
          console.error("Location status save error:", saveError);
        } finally {
          setSharingLocation(false);
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      }
    );
  }

  // LOADING UI
  if (loading) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          background: "linear-gradient(to right, #f7f3e8, #d9f0a3)",
        }}
      >
        <h1>Loading...</h1>
      </div>
    );
  }

  // ITEM NOT FOUND UI
  if (!item) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          background: "linear-gradient(to right, #f7f3e8, #d9f0a3)",
        }}
      >
        <div
          style={{
            backgroundColor: "white",
            padding: "40px",
            borderRadius: "15px",
            boxShadow: "0 4px 10px rgba(0,0,0,0.2)",
            textAlign: "center",
          }}
        >
          <h1>Item Not Found</h1>
          <p>The item you scanned does not exist.</p>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "linear-gradient(to right, #f7f3e8, #d9f0a3)",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "20px",
      }}
    >
      {/* HEADER */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <h1 style={{ color: "#222", fontSize: "32px" }}>
          NFC TapTrack
        </h1>
      </div>

      {/* CENTER CONTENT */}
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          flex: 1,
        }}
      >
        <div
          style={{
            width: "700px",
            maxWidth: "100%",
            backgroundColor: "#f8f8e8",
            borderRadius: "15px",
            overflow: "hidden",
            boxShadow: "0 5px 15px rgba(0,0,0,0.2)",
            margin: "20px 0",
          }}
        >
          {/* IMAGE SECTION */}
          <div
            style={{
              height: "250px",
              backgroundImage:
                "url('https://images.unsplash.com/photo-1516321318423-f06f85e504b3?q=80&w=1200&auto=format&fit=crop')",
              backgroundSize: "cover",
              backgroundPosition: "center",
              position: "relative",
            }}
          >
            <div
              style={{
                position: "absolute",
                inset: 0,
                backgroundColor: "rgba(0,0,0,0.45)",
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
                alignItems: "center",
                color: "white",
                textAlign: "center",
                padding: "20px",
              }}
            >
              <h2>Lost Item Detected</h2>

              <p style={{ maxWidth: "500px", lineHeight: "1.6" }}>
                This item belongs to someone.
                Please surrender this item to the
                STI COLLEGE CALOOCAN.
              </p>
            </div>
          </div>

          {/* ITEM INFO */}
          <div style={{ padding: "35px" }}>
            <div style={{ marginBottom: "20px" }}>
              <p style={{ color: "gray", marginBottom: "5px" }}>
                Item Code
              </p>
              <h2>{item.item_code}</h2>
            </div>

            <div style={{ marginBottom: "20px" }}>
              <p style={{ color: "gray", marginBottom: "5px" }}>
                Item Name
              </p>
              <h2>{item.item_name}</h2>
            </div>

            <div
              style={{
                backgroundColor: "#222",
                color: "white",
                padding: "15px",
                borderRadius: "10px",
                textAlign: "center",
                marginTop: "20px",
              }}
            >
              <h2>Status: {item.status}</h2>
            </div>

            {/* SCAN STATUS */}
            <p
              style={{
                color: "#555",
                fontSize: "13px",
                textAlign: "center",
                marginTop: "18px",
              }}
            >
              {scanMessage}
            </p>

            {/* OPTIONAL GPS LOCATION PANEL */}
            <div
              style={{
                backgroundColor: "#ffffff",
                border: "1px solid #d5dfc5",
                borderRadius: "12px",
                padding: "22px",
                marginTop: "20px",
                textAlign: "center",
              }}
            >
              <div style={{ fontSize: "30px" }}>📍</div>

              <h3 style={{ color: "#245c3a", margin: "10px 0" }}>
                Help Us Locate This Item
              </h3>

              <p
                style={{
                  color: "#555",
                  fontSize: "14px",
                  lineHeight: "1.6",
                }}
              >
                You may voluntarily share your current location
                to help the owner or campus staff identify where
                this item was scanned. Your location will only
                be shared if you grant permission.
              </p>

              <button
                onClick={shareLocation}
                disabled={
                  sharingLocation ||
                  !scanId ||
                  !locationToken ||
                  locationStatus !== "not_shared"
                }
                style={{
                  backgroundColor:
                    locationStatus === "shared" ? "#6b8f71" : "#176b45",
                  color: "white",
                  border: "none",
                  borderRadius: "8px",
                  padding: "13px 22px",
                  fontSize: "15px",
                  fontWeight: "bold",
                  cursor:
                    sharingLocation || !scanId ||
                    locationStatus === "shared"
                      ? "not-allowed"
                      : "pointer",
                  opacity:
                    sharingLocation || !scanId ||
                    locationStatus === "shared"
                      ? 0.65
                      : 1,
                  width: "100%",
                  maxWidth: "280px",
                }}
              >
                {sharingLocation
                  ? "Getting Location..."
                  : locationStatus === "shared"
                  ? "Location Shared ✓"
                  : "Share My Location"}
              </button>

              <p
                style={{
                  color: "#666",
                  fontSize: "12px",
                  lineHeight: "1.5",
                  marginTop: "12px",
                }}
              >
                {locationMessage}
              </p>

              <p
                style={{
                  color: "#888",
                  fontSize: "11px",
                  marginTop: "8px",
                }}
              >
                Optional. You can continue without sharing your location.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* FOOTER */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "15px",
          marginTop: "20px",
          fontSize: "14px",
          color: "#333",
        }}
      >
        <div>
          <h4>Help</h4>
          <p>Customer Support</p>
          <p>Terms &amp; Conditions</p>
          <p>Privacy Policy</p>
        </div>

        <div style={{ textAlign: "center" }}>
          <p>© 2026 NFC TapTrack</p>
          <p>All Rights Reserved</p>
        </div>

        <div>
          <h4>Contact</h4>
          <p>Tel: +63 09123456789</p>
          <p>Email: nfctaptrack@gmail.com</p>
        </div>
      </div>
    </div>
  );
}

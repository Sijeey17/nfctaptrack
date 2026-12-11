
import { useRouter } from "next/router";
import { useEffect, useRef, useState } from "react";
import supabase from "../../lib/supabase";

export default function ItemPage() {
  const router = useRouter();
  const { code } = router.query;

  const [item, setItem] = useState(null);
  const [loading, setLoading] = useState(true);

  // NFC scan states
  const [scanId, setScanId] = useState(null);
  const [locationToken, setLocationToken] = useState(null);
  const [scanMessage, setScanMessage] = useState(
    "Recording your scan..."
  );

  // GPS states
  const [sharingLocation, setSharingLocation] = useState(false);
  const [locationStatus, setLocationStatus] = useState("not_shared");
  const [locationMessage, setLocationMessage] = useState(
    "Your location will only be shared if you choose to allow it."
  );

  const scanStartedFor = useRef(null);

  // Load item and record NFC scan
  useEffect(() => {
    if (!router.isReady || !code) return;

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
        .eq("is_deleted", false)
        .maybeSingle();

      if (error || !data) {
        console.error("Item loading error:", error);
        setLoading(false);
        return;
      }

      setItem(data);
      setLoading(false);

      // Prevent duplicate scan requests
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

        setScanId(result.scan_id);
        setLocationToken(result.location_token);
        setScanMessage("Your scan has been recorded successfully.");
      } catch (error) {
        console.error("NFC scan error:", error);

        setScanMessage(
          "We couldn't record your scan. Please refresh the page."
        );

        scanStartedFor.current = null;
      }
    }

    loadItem();
  }, [router.isReady, code]);

  // Save optional location
  async function saveLocation(payload) {
    const response = await fetch("/api/nfc-location", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        scan_id: scanId,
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

  // Request location only when visitor clicks the button
  async function shareLocation() {
    if (!scanId || !locationToken) {
      setLocationMessage(
        "Please wait until your scan has been recorded."
      );
      return;
    }

    if (!navigator.geolocation) {
      try {
        await saveLocation({
          location_status: "unavailable",
        });

        setLocationStatus("unavailable");
        setLocationMessage(
          "Location services are not supported. Your scan is still recorded."
        );
      } catch (error) {
        console.error(error);
        setLocationMessage("Unable to save location status. Please try again.");
      }
      return;
    }

    setSharingLocation(true);
    setLocationMessage("Waiting for your location permission...");

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          await saveLocation({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracy_meters: position.coords.accuracy,
            location_status: "shared",
          });

          setLocationStatus("shared");
          setLocationMessage(
            "Thank you! Your location has been shared successfully."
          );
        } catch (error) {
          console.error("GPS save error:", error);
          setLocationMessage(
            "We received your location but couldn't save it. Please try again."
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
            "Location permission was declined. Your scan is still recorded.";
        } else if (error.code === 3) {
          status = "timeout";
          message =
            "The location request timed out. Your scan is still recorded.";
        }

        try {
          await saveLocation({
            location_status: status,
          });

          setLocationStatus(status);
          setLocationMessage(message);
        } catch (saveError) {
          console.error("Location status save error:", saveError);
          setLocationMessage(
            "We couldn't save the location status. Your scan is still recorded."
          );
        } finally {
          setSharingLocation(false);
        }
      },
      {
        enableHighAccuracy: false,
        timeout: 30000,
        maximumAge: 10000,
      }
    );
  }

  // Shared page styles
  const pageStyle = {
    minHeight: "100vh",
    background: "linear-gradient(135deg, #071b13, #10291e, #071b13)",
    color: "#e5eee8",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    padding: "40px 20px",
    fontFamily: "Arial, sans-serif",
  };

  const cardStyle = {
    width: "100%",
    maxWidth: "790px",
    backgroundColor: "#14251d",
    border: "1px solid #294235",
    borderRadius: "24px",
    overflow: "hidden",
    boxShadow: "0 20px 50px rgba(0,0,0,0.3)",
  };

  // Loading screen
  if (loading) {
    return (
      <div style={pageStyle}>
        <h2 style={{ color: "#27ae78" }}>Loading TapTrack...</h2>
      </div>
    );
  }

  // Item not found
  if (!item) {
    return (
      <div style={pageStyle}>
        <div style={{ ...cardStyle, padding: "40px", textAlign: "center" }}>
          <h1>Item Not Found</h1>
          <p style={{ color: "#a9bdb0" }}>
            The item you scanned does not exist.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div style={pageStyle}>

      {/* MAIN CARD */}
      <main style={cardStyle}>

        {/* GREEN HEADER */}
        <div
          style={{
            background: "linear-gradient(120deg, #209d70, #24a779)",
            padding: "35px 45px",
            display: "flex",
            alignItems: "center",
            gap: "18px",
          }}
        >
          <div
            style={{
              width: "55px",
              height: "55px",
              borderRadius: "15px",
              backgroundColor: "rgba(0,0,0,0.15)",
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              fontSize: "30px",
            }}
          >
          <span className="brand-mark brand-icon">
            <img src="/taptrack-icon.svg" alt="" />
          </span>
          </div>

          <div>
            <h2 style={{ margin: 0, color: "white", fontSize: "22px" }}>
              TapTrack
            </h2>
            <p style={{ margin: "7px 0 0", color: "#d7f5e7" }}>
              Campus lost & found
            </p>
          </div>
        </div>

        {/* ITEM INFORMATION */}
        <div style={{ padding: "38px 35px" }}>

          <p
            style={{
              color: "#27ae78",
              fontSize: "13px",
              fontWeight: "bold",
              letterSpacing: "1.5px",
              margin: "0 0 16px",
            }}
          >
            NFC ITEM IDENTIFICATION
          </p>

          <h1
            style={{
              fontSize: "34px",
              fontWeight: "500",
              margin: "0 0 18px",
              color: "#f0f5f1",
            }}
          >
            {item.item_name}
          </h1>

          <p
            style={{
              color: "#a9bdb0",
              fontSize: "16px",
              lineHeight: "1.8",
              margin: "0 0 25px",
            }}
          >
            This item is registered with NFC TapTrack. If you found it,
            please hand it to the campus lost and found desk so it can
            be returned to its owner.
          </p>

          {/* ITEM STATUS */}
          <div
            style={{
              backgroundColor: "#1b3025",
              padding: "18px 20px",
              borderRadius: "12px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "12px",
              flexWrap: "wrap",
              marginBottom: "25px",
            }}
          >
            <span style={{ color: "#b6c8bc" }}>
              Current item status
            </span>

            <span
              style={{
                backgroundColor: "#174b35",
                color: "#80e5ad",
                padding: "8px 15px",
                borderRadius: "25px",
                fontWeight: "bold",
                fontSize: "14px",
              }}
            >
              ● {item.status}
            </span>
          </div>

          {/* ITEM CODE */}
          <p
            style={{
              color: "#82998a",
              fontSize: "13px",
              marginBottom: "30px",
            }}
          >
            Item reference · {item.item_code}
          </p>

          {/* SCAN MESSAGE */}
          <div
            style={{
              borderTop: "1px solid #294235",
              paddingTop: "22px",
              marginBottom: "22px",
              color: "#a9bdb0",
              fontSize: "13px",
            }}
          >
            <span style={{ color: "#27ae78" }}>● </span>
            {scanMessage}
          </div>

          {/* OPTIONAL GPS PANEL */}
          <div
            style={{
              backgroundColor: "#192e23",
              border: "1px solid #31513e",
              borderRadius: "15px",
              padding: "25px",
              textAlign: "center",
            }}
          >
            <h3
              style={{
                color: "#65d49b",
                margin: "0 0 12px",
                fontSize: "19px",
              }}
            >
              Help Us Locate This Item
            </h3>

            <p
              style={{
                color: "#a9bdb0",
                fontSize: "14px",
                lineHeight: "1.8",
                margin: "0 0 20px",
              }}
            >
              You may voluntarily share your current location to help
              the owner or campus staff identify where this item was
              scanned. Your location will only be shared if you grant
              permission.
            </p>

            <button
              onClick={shareLocation}
              disabled={
                sharingLocation ||
                !scanId ||
                !locationToken ||
                locationStatus === "shared"
              }
              style={{
                backgroundColor:
                  locationStatus === "shared" ? "#286b4d" : "#209d70",
                color: "white",
                border: "none",
                borderRadius: "9px",
                padding: "15px 25px",
                fontSize: "15px",
                fontWeight: "bold",
                cursor:
                  sharingLocation ||
                  !scanId ||
                  !locationToken ||
                  locationStatus === "shared"
                    ? "not-allowed"
                    : "pointer",
                opacity:
                  sharingLocation ||
                  !scanId ||
                  !locationToken ||
                  locationStatus === "shared"
                    ? 0.65
                    : 1,
                width: "100%",
                maxWidth: "300px",
              }}
            >
              {sharingLocation
                ? "Getting Location..."
                : locationStatus === "shared"
                ? "Location Shared ✓"
                : locationStatus === "timeout"
                ? "Try Sharing Location Again"
                : locationStatus === "denied"
                ? "Try Again"
                : locationStatus === "unavailable"
                ? "Retry Location Sharing"
                : "Share My Location"}
            </button>

            <p
              style={{
                color: "#a9bdb0",
                fontSize: "12px",
                lineHeight: "1.6",
                margin: "15px 0 0",
              }}
            >
              {locationMessage}
            </p>

            <p
              style={{
                color: "#71877a",
                fontSize: "11px",
                margin: "10px 0 0",
              }}
            >
              Optional. You can continue without sharing your location.
            </p>
          </div>
        </div>

        {/* CARD FOOTER */}
        <div
          style={{
            borderTop: "1px solid #294235",
            padding: "22px 35px",
            color: "#a9bdb0",
            fontSize: "13px",
          }}
        >
          <span style={{ color: "#27ae78" }}>✓ </span>
          Thank you for helping return this belonging.
        </div>
      </main>

      {/* PAGE FOOTER */}
      <footer
        style={{
          textAlign: "center",
          color: "#82998b",
          fontSize: "13px",
          marginTop: "55px",
        }}
      >
        © 2026 NFC TapTrack
      </footer>
    </div>
  );
}

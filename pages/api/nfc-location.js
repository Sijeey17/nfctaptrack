
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      message: "Method not allowed",
    });
  }

  try {
    const {
      scan_id,
      location_token,
      latitude,
      longitude,
      accuracy_meters,
      location_status,
    } = req.body || {};

    // Validate scan ID
    if (
      !scan_id ||
      !/^[1-9]\d*$/.test(String(scan_id))
    ) {
      return res.status(400).json({
        success: false,
        message: "A valid scan ID is required.",
      });
    }

    // Validate private token
    if (
      typeof location_token !== "string" ||
      !/^[a-f0-9]{64}$/i.test(location_token)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid location authorization token.",
      });
    }

    // Only these location statuses are accepted
    const allowedStatuses = [
      "shared",
      "denied",
      "unavailable",
      "timeout",
    ];

    if (!allowedStatuses.includes(location_status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid location status.",
      });
    }

    let locationData = {
      latitude: null,
      longitude: null,
      accuracy_meters: null,
      location_status,
    };

    // Coordinates are required only when location is shared
    if (location_status === "shared") {
      const validCoordinates =
        typeof latitude === "number" &&
        Number.isFinite(latitude) &&
        latitude >= -90 &&
        latitude <= 90 &&
        typeof longitude === "number" &&
        Number.isFinite(longitude) &&
        longitude >= -180 &&
        longitude <= 180 &&
        typeof accuracy_meters === "number" &&
        Number.isFinite(accuracy_meters) &&
        accuracy_meters >= 0;

      if (!validCoordinates) {
        return res.status(400).json({
          success: false,
          message: "Invalid GPS coordinates or accuracy.",
        });
      }

      locationData = {
        latitude,
        longitude,
        accuracy_meters,
        location_status: "shared",
      };
    }

    // Update only the scan matching BOTH the ID and private token.
    // The status condition prevents changing a location after
    // it has already been submitted.
    const { data, error } = await supabase
      .from("NFC_Scans")
      .update(locationData)
      .eq("id", String(scan_id))
      .eq("location_token", location_token)
      .in("location_status", ["not_shared", "timeout", "unavailable", "denied",])
      .select("id, location_status")
      .maybeSingle();

    if (error) {
      console.error("GPS database error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to save location.",
      });
    }

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Scan not found, token invalid, or location already submitted.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Location information saved successfully.",
      scan_id: data.id,
      location_status: data.location_status,
    });

  } catch (error) {
    console.error("NFC location API error:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error.",
    });
  }
}

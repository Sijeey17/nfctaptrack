import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "crypto";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export default async function handler(req, res) {
  // Only allow POST requests
  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      message: "Method not allowed",
    });
  }

  try {
    const { item_code } = req.body || {};

    // Validate item code
    if (!item_code || typeof item_code !== "string") {
      return res.status(400).json({
        success: false,
        message: "Item code is required",
      });
    }

    // Generate a secure, unique token for optional GPS submission
    const locationToken = randomBytes(32).toString("hex");

    // 1. Verify that the item exists
    const { data: item, error: itemError } = await supabase
      .from("Items_Table")
      .select("item_code, item_name")
      .eq("item_code", item_code)
      .eq("is_deleted", false)
      .maybeSingle();

    if (itemError || !item) {
      if (itemError) {
        console.error("Item lookup error:", itemError);
      }

      return res.status(404).json({
        success: false,
        message: "Item not found",
      });
    }

    // 2. Record the scan immediately
    const { data: scan, error: scanError } = await supabase
      .from("NFC_Scans")
      .insert([
        {
          item_code: item.item_code,
          item_name: item.item_name,
          user_agent: req.headers["user-agent"] || null,
          location_status: "not_shared",
          location_token: locationToken,
        },
      ])
      .select("id")
      .single();

    if (scanError) {
      console.error("Scan recording error:", scanError);

      return res.status(500).json({
        success: false,
        message: "Failed to record NFC scan",
      });
    }

    // 3. Create the notification
    const { error: notificationError } = await supabase
      .from("Notifications")
      .insert([
        {
          item_code: item.item_code,
          item_name: item.item_name,
          message: `${item.item_name} was scanned.`,
          is_read: false,
        },
      ]);

    if (notificationError) {
      console.error("Notification creation error:", notificationError);
    }

    // 4. Return scan ID and location token to the visitor's browser
    return res.status(200).json({
      success: true,
      message: "NFC scan recorded successfully",
      scan_id: scan.id,
      location_token: locationToken,
      item_code: item.item_code,
      item_name: item.item_name,
      notification_created: !notificationError,
    });

  } catch (error) {
    console.error("NFC scan API error:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
}

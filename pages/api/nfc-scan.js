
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
    const { item_code } = req.body;

    if (!item_code || typeof item_code !== "string") {
      return res.status(400).json({
        success: false,
        message: "Item code is required",
      });
    }

    // 1. Verify that the item exists
    const { data: item, error: itemError } = await supabase
      .from("Items_Table")
      .select("item_code, item_name")
      .eq("item_code", item_code)
      .maybeSingle();

    if (itemError || !item) {
      return res.status(404).json({
        success: false,
        message: "Item not found",
      });
    }

    // 2. Record the scan immediately.
    // GPS coordinates will be attached separately later.
    const { data: scan, error: scanError } = await supabase
      .from("NFC_Scans")
      .insert([
        {
          item_code: item.item_code,
          item_name: item.item_name,
          user_agent: req.headers["user-agent"] || null,
          location_status: "not_shared",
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

    // 3. Create the existing notification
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

    // 4. Return the scan ID for the upcoming GPS feature
    return res.status(200).json({
      success: true,
      message: "NFC scan recorded successfully",
      scan_id: scan.id,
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

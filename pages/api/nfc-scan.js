
import { createClient } from "@supabase/supabase-js";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { item_code } = req.body || {};

    if (!item_code || typeof item_code !== "string") {
      return res.status(400).json({ error: "Invalid item code" });
    }

    // Find the registered item
    const { data: item, error: itemError } = await supabaseAdmin
      .from("Items_Table")
      .select("item_code, item_name")
      .eq("item_code", item_code)
      .maybeSingle();

    if (itemError) {
      console.error("Item lookup error:", itemError);
      return res.status(500).json({ error: "Could not verify item" });
    }

    if (!item) {
      return res.status(404).json({ error: "Item not found" });
    }

    // Record the NFC scan
    const { error: scanError } = await supabaseAdmin
      .from("NFC_Scans")
      .insert({
        item_code: item.item_code,
        item_name: item.item_name || "Registered item",
        user_agent: req.headers["user-agent"] || null
      });

    if (scanError) {
      console.error("Scan recording error:", scanError);
      return res.status(500).json({ error: "Could not record scan" });
    }

    // Create an inbox notification
    const { error: notificationError } = await supabaseAdmin
      .from("Notifications")
      .insert({
        item_code: item.item_code,
        item_name: item.item_name || "Registered item",
        message: `Someone scanned the NFC tag for ${item.item_name || "a registered item"}.`
      });

    if (notificationError) {
      console.error("Notification creation error:", notificationError);
      return res.status(500).json({
        error: "Scan recorded, but notification could not be created"
      });
    }

    return res.status(200).json({
      success: true,
      message: "NFC scan recorded"
    });

  } catch (error) {
    console.error("NFC scan API error:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
}

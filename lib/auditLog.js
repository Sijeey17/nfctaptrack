import supabase from "./supabase";

export async function logAdminAction({
  action,
  entityType,
  entityId,
  itemCode = null,
  details = {},
}) {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    console.error("Could not identify admin for audit log:", authError);
    return { error: authError || new Error("No authenticated admin") };
  }

  const { error } = await supabase.from("Logs_Table").insert([
    {
      action,
      item_code: itemCode,
      admin_email: user.email || "Unknown administrator",
      entity_type: entityType,
      entity_id: String(entityId),
      details,
    },
  ]);

  if (error) {
    console.error("Could not save audit log:", error);
  }

  return { error };
}
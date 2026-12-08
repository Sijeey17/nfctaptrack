
import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { FiCheckCircle } from "react-icons/fi";

import supabase from "../../../lib/supabase";
import AdminShell from "../../../components/AdminShell";
import { logAdminAction } from "../../../lib/auditLog";

export default function EditItem() {
  const router = useRouter();
  const { id } = router.query;

  const [itemCode, setItemCode] = useState("");
  const [itemName, setItemName] = useState("");
  const [status, setStatus] = useState("");
  const [ownerId, setOwnerId] = useState("");

  const [originalItem, setOriginalItem] = useState(null);

  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!router.isReady || !id) return;

    let active = true;

    async function loadItem() {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!active) return;

      if (!user) {
        router.push("/login");
        return;
      }

      const { data, error } = await supabase
        .from("Items_Table")
        .select("*")
        .eq("item_code", id)
        .single();

      if (!active) return;

      if (error || !data) {
        setMessage("This item could not be found.");
        setLoading(false);
        return;
      }

      setItemCode(data.item_code);
      setItemName(data.item_name || "");
      setStatus(data.status || "Active");
      setOwnerId(data.owner_id || "");

      // Keep the original values for the audit history.
      setOriginalItem({
        item_name: data.item_name || "",
        status: data.status || "Active",
        owner_id: data.owner_id || "",
      });

      setLoading(false);
    }

    loadItem();

    return () => {
      active = false;
    };
  }, [id, router.isReady, router]);

  async function updateItem(e) {
    e.preventDefault();

    if (!itemName.trim() || !status) {
      setMessage("Add an item name and select a status.");
      return;
    }

    if (!originalItem || busy) return;

    const updatedName = itemName.trim();

    // Check whether anything actually changed.
    const hasChanges =
      updatedName !== originalItem.item_name ||
      status !== originalItem.status;

    if (!hasChanges) {
      setMessage("No changes were made to this item.");
      return;
    }

    setBusy(true);
    setMessage("");

    try {
      // Update the item record.
      const { error } = await supabase
        .from("Items_Table")
        .update({
          item_name: updatedName,
          status,
        })
        .eq("item_code", itemCode);

      if (error) {
        throw error;
      }

      // Record the change in Logs_Table.
      const { error: auditError } = await logAdminAction({
        action: "Updated Item",
        entityType: "item",
        entityId: itemCode,
        itemCode,
        ownerId,
        details: {
          item_name: updatedName,
          owner_id: ownerId,

          previous_values: {
            item_name: originalItem.item_name,
            status: originalItem.status,
          },

          updated_values: {
            item_name: updatedName,
            status,
          },

          changed_fields: [
            ...(updatedName !== originalItem.item_name
              ? ["item_name"]
              : []),
            ...(status !== originalItem.status
              ? ["status"]
              : []),
          ],

          updated_at: new Date().toISOString(),
        },
      });

      if (auditError) {
        console.error("Item updated, but audit logging failed:", auditError);

        setMessage(
          "Item updated, but its activity log could not be saved. Please check Logs_Table permissions."
        );

        return;
      }

      router.push("/admin/dashboard");

    } catch (error) {
      console.error("Update item error:", error);

      setMessage(
        error.message || "Could not update this item."
      );
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="loading-page">
        Loading item details…
      </div>
    );
  }

  return (
    <AdminShell>
      <div className="page-content">
        <div className="page-heading">
          <div>
            <div className="eyebrow">Item directory</div>

            <h1 className="page-title">Edit item</h1>

            <p className="page-subtitle">
              Update the display name or current status for this record.
            </p>
          </div>
        </div>

        <div className="form-layout">
          <section className="form-card">
            <h2>Item details</h2>

            <p className="form-intro">
              The item code and owner connection are shown for reference.
            </p>

            <form onSubmit={updateItem}>
              <div className="field-grid">
                <div className="field">
                  <label htmlFor="item-code">Item code</label>

                  <input
                    id="item-code"
                    value={itemCode}
                    readOnly
                  />
                </div>

                <div className="field">
                  <label htmlFor="owner-id">
                    Owner student ID
                  </label>

                  <input
                    id="owner-id"
                    value={ownerId}
                    readOnly
                  />
                </div>

                <div className="field field-wide">
                  <label htmlFor="item-name">Item name</label>

                  <input
                    id="item-name"
                    value={itemName}
                    onChange={(e) => setItemName(e.target.value)}
                  />
                </div>

                <div className="field field-wide">
                  <label htmlFor="item-status">
                    Current status
                  </label>

                  <select
                    id="item-status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                  >
                    <option>Active</option>
                    <option>Inactive</option>
                    <option>Lost</option>
                    <option>Found</option>
                  </select>
                </div>
              </div>

              {message && (
                <div
                  className={`notice ${
                    message.startsWith("Item updated,") ||
                    message.startsWith("No changes")
                      ? ""
                      : "error"
                  }`}
                  role="status"
                >
                  {message}
                </div>
              )}

              <div className="form-actions">
                <button
                  type="button"
                  className="button"
                  onClick={() => router.push("/admin/dashboard")}
                  disabled={busy}
                >
                  Cancel
                </button>

                <button
                  className="button button-primary"
                  disabled={busy || !originalItem}
                >
                  <FiCheckCircle />

                  {busy ? "Saving…" : "Save changes"}
                </button>
              </div>
            </form>
          </section>

          <aside className="info-card">
            <h3>Keep item status current</h3>

            <p>
              Status helps administrators quickly understand what
              needs attention.
            </p>

            <ul>
              <li>
                <strong>Active:</strong> Currently with the owner.
              </li>
              <li>
                <strong>Inactive:</strong> No longer actively tracked.
              </li>
              <li>
                <strong>Lost:</strong> Owner has reported it missing.
              </li>
              <li>
                <strong>Found:</strong> Item has been recovered.
              </li>
            </ul>
          </aside>
        </div>
      </div>
    </AdminShell>
  );
}

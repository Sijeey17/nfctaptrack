
import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { FiCheckCircle } from "react-icons/fi";

import supabase from "../../lib/supabase";
import AdminShell from "../../components/AdminShell";
import { logAdminAction } from "../../lib/auditLog";

export default function AddItem() {
  const router = useRouter();

  const [itemCode, setItemCode] = useState("");
  const [itemName, setItemName] = useState("");
  const [status, setStatus] = useState("Active");
  const [ownerId, setOwnerId] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;

    async function generateItemCode() {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.push("/login");
        return;
      }

      const { data, error } = await supabase
        .from("Items_Table")
        .select("item_code")
        .order("item_code", { ascending: false })
        .limit(1);

      if (!active || error) return;

      const last = parseInt(data?.[0]?.item_code, 10);

      setItemCode(
        Number.isFinite(last) ? String(last + 1) : "1000"
      );
    }

    generateItemCode();

    return () => {
      active = false;
    };
  }, [router]);

  async function addItem(e) {
    e.preventDefault();

    if (
      !itemCode ||
      !itemName.trim() ||
      !status ||
      !ownerId.trim()
    ) {
      setMessage("Fill in each field before saving.");
      return;
    }

    setBusy(true);
    setMessage("");

    try {
      // Verify that the owner exists.
      const {
        data: owner,
        error: ownerError,
      } = await supabase
        .from("Owners_Table")
        .select("student_id")
        .eq("student_id", ownerId.trim());

      if (ownerError || !owner?.length) {
        setMessage(
          "Owner student ID was not found. Add the owner first."
        );
        return;
      }

      // Register the item.
      const { error: insertError } = await supabase
        .from("Items_Table")
        .insert([
          {
            item_code: itemCode,
            item_name: itemName.trim(),
            status,
            owner_id: ownerId.trim(),
          },
        ]);

      if (insertError) {
        setMessage(
          insertError.message || "Could not register this item."
        );
        return;
      }

      // Record the action in the audit history.
      const { error: auditError } = await logAdminAction({
        action: "Added Item",
        entityType: "item",
        entityId: itemCode,
        itemCode,
        ownerId: ownerId.trim(),
        details: {
          item_name: itemName.trim(),
          owner_id: ownerId.trim(),
          status,
          registered_at: new Date().toISOString(),
        },
    });

      if (auditError) {
        setMessage(
          "Item registered, but its activity log could not be saved. Please check Logs_Table permissions."
        );
        return;
      }

      setMessage("Item registered successfully!");

      setTimeout(() => {
        router.push("/admin/dashboard");
      }, 1200);

    } catch (error) {
      console.error("Add item error:", error);
      setMessage(
        error.message || "Something went wrong while registering the item."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminShell>
      <div className="page-content">
        <div className="page-heading">
          <div>
            <div className="eyebrow">Item directory</div>
            <h1 className="page-title">Register an item</h1>
            <p className="page-subtitle">
              Create an item record and connect it to an owner.
            </p>
          </div>
        </div>

        <div className="form-layout">
          <section className="form-card">
            <h2>Item details</h2>

            <p className="form-intro">
              The item code can be written to an NFC sticker after saving.
            </p>

            <form onSubmit={addItem}>
              <div className="field-grid">
                <div className="field">
                  <label htmlFor="item-code">Item code</label>

                  <input
                    id="item-code"
                    value={itemCode}
                    readOnly
                    placeholder="Generating..."
                  />

                  <span className="field-help">
                    Generated from the latest registered code.
                  </span>
                </div>

                <div className="field">
                  <label htmlFor="item-name">Item name</label>

                  <input
                    id="item-name"
                    value={itemName}
                    onChange={(e) => setItemName(e.target.value)}
                    placeholder="e.g. Black wallet"
                  />
                </div>

                <div className="field">
                  <label htmlFor="owner-id">
                    Owner student ID
                  </label>

                  <input
                    id="owner-id"
                    value={ownerId}
                    onChange={(e) => setOwnerId(e.target.value)}
                    placeholder="e.g. 2024001234"
                  />
                </div>

                <div className="field">
                  <label htmlFor="item-status">Current status</label>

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
                    message.startsWith("Fill") ||
                    message.startsWith("Owner") ||
                    message.startsWith("Could") ||
                    message.startsWith("Something") ||
                    message.startsWith("Item registered,")
                      ? "error"
                      : ""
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
                  disabled={busy || !itemCode}
                >
                  <FiCheckCircle />
                  {busy ? "Saving..." : "Save item"}
                </button>
              </div>
            </form>
          </section>

          <aside className="info-card">
            <h3>Next step: connect the NFC tag</h3>

            <p>
              Once saved, open the item directory and select its NFC
              link. Write that URL to a compatible NFC sticker.
            </p>

            <ul>
              <li>Make sure the owner is in the directory first.</li>
              <li>Use a unique label for each physical item.</li>
              <li>Update an item's status when it is lost or returned.</li>
            </ul>
          </aside>
        </div>
      </div>
    </AdminShell>
  );
}

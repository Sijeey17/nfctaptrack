import ConfirmModal from "../../components/ConfirmModal";
import { useCallback, useEffect, useMemo, useState } from "react";
import supabase from "../../lib/supabase";
import AdminShell from "../../components/AdminShell";
import { logAdminAction } from "../../lib/auditLog";

export default function TrashPage() {
  const [activeTab, setActiveTab] = useState("items");
  const [deletedItems, setDeletedItems] = useState([]);
  const [deletedOwners, setDeletedOwners] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState(null);
  const [notice, setNotice] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [confirmRequest, setConfirmRequest] = useState(null);

  const loadTrash = useCallback(async () => {
    setLoading(true);
    setErrorMessage("");

    try {
      const [itemsResult, ownersResult] = await Promise.all([
        supabase
          .from("Items_Table")
          .select("*")
          .eq("is_deleted", true)
          .order("deleted_at", { ascending: false }),

        supabase
          .from("Owners_Table")
          .select("*")
          .eq("is_deleted", true)
          .order("deleted_at", { ascending: false }),
      ]);

      if (itemsResult.error) throw itemsResult.error;
      if (ownersResult.error) throw ownersResult.error;

      setDeletedItems(itemsResult.data || []);
      setDeletedOwners(ownersResult.data || []);
    } catch (error) {
      console.error("Trash loading error:", error);
      setErrorMessage(error.message || "Unable to load Trash.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTrash();
  }, [loadTrash]);

  const filteredItems = useMemo(() => {
    const term = search.trim().toLowerCase();

    if (!term) return deletedItems;

    return deletedItems.filter((item) =>
      [
        item.item_name,
        item.item_code,
        item.owner_id,
        item.status,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term))
    );
  }, [deletedItems, search]);

  const filteredOwners = useMemo(() => {
    const term = search.trim().toLowerCase();

    if (!term) return deletedOwners;

    return deletedOwners.filter((owner) =>
      [
        owner.name,
        owner.student_id,
        owner.owner_email,
        owner.contact,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term))
    );
  }, [deletedOwners, search]);

  function formatDate(value) {
    if (!value) return "Unknown date";

    return new Date(value).toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  async function restoreItem(item) {
    const key = `item-${item.item_code}`;
    setBusyKey(key);
    setNotice("");
    setErrorMessage("");

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        throw new Error("Your administrator session could not be verified.");
      }

      const { data, error } = await supabase
        .from("Items_Table")
        .update({
          is_deleted: false,
          deleted_at: null,
          deleted_by: null,
          deletion_batch_id: null,
        })
        .eq("item_code", item.item_code)
        .eq("is_deleted", true)
        .select("item_code");

      if (error) throw error;

      if (!data || data.length === 0) {
        throw new Error("This item was not found in Trash.");
      }

      const { error: logError } = await logAdminAction({
        action: "Restored Item",
        entityType: "item",
        entityId: item.item_code,
        itemCode: item.item_code,
        details: {
          item_name: item.item_name,
          owner_id: item.owner_id,
          restoration_type: "restore",
          previous_deletion_batch_id: item.deletion_batch_id,
        },
      });

      if (logError) {
        console.error("Item restoration audit log failed:", logError);
        setNotice(
          "Item restored, but its audit log could not be saved. Check Logs_Table permissions."
        );
      } else {
        setNotice(`${item.item_name} was successfully restored.`);
      }

      await loadTrash();
    } catch (error) {
      console.error("Item restoration error:", error);
      setErrorMessage(error.message || "Unable to restore this item.");
    } finally {
      setBusyKey(null);
    }
  }

  async function restoreOwner(owner) {
    if (!owner.deletion_batch_id) {
      setErrorMessage(
        "This owner has no deletion batch ID. Automatic linked-item restoration is unavailable. Please check this record before restoring it."
      );
      return;
    }

    const key = `owner-${owner.student_id}`;
    setBusyKey(key);
    setNotice("");
    setErrorMessage("");

    let ownerRestored = false;

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        throw new Error("Your administrator session could not be verified.");
      }

      // Restore the owner first.
      const { data: restoredOwner, error: ownerError } = await supabase
        .from("Owners_Table")
        .update({
          is_deleted: false,
          deleted_at: null,
          deleted_by: null,
          deletion_batch_id: null,
        })
        .eq("student_id", owner.student_id)
        .eq("is_deleted", true)
        .select("student_id");

      if (ownerError) throw ownerError;

      if (!restoredOwner || restoredOwner.length === 0) {
        throw new Error("This owner was not found in Trash.");
      }

      ownerRestored = true;

      // Restore only items from this owner's original deletion batch.
      const { data: restoredItems, error: itemsError } = await supabase
        .from("Items_Table")
        .update({
          is_deleted: false,
          deleted_at: null,
          deleted_by: null,
          deletion_batch_id: null,
        })
        .eq("deletion_batch_id", owner.deletion_batch_id)
        .eq("is_deleted", true)
        .select("item_code, item_name");

      if (itemsError) throw itemsError;

      const { error: logError } = await logAdminAction({
        action: "Restored Owner",
        entityType: "owner",
        entityId: owner.student_id,
        ownerId: owner.student_id,
        details: {
          owner_name: owner.name,
          student_id: owner.student_id,
          restoration_type: "restore_owner_and_linked_items",
          deletion_batch_id: owner.deletion_batch_id,
          restored_items: (restoredItems || []).map((item) => ({
            item_code: item.item_code,
            item_name: item.item_name,
          })),
        },
      });

      if (logError) {
        console.error("Owner restoration audit log failed:", logError);
        setNotice(
          `Owner and ${restoredItems?.length || 0} linked item(s) restored, but the audit log could not be saved.`
        );
      } else {
        setNotice(
          `${owner.name} and ${restoredItems?.length || 0} linked item(s) were successfully restored.`
        );
      }

      await loadTrash();
    } catch (error) {
      console.error("Owner restoration error:", error);

      // If the owner was restored but its items failed, put the owner
      // back into Trash so the batch is not left partially restored.
      if (ownerRestored) {
        const { error: rollbackError } = await supabase
          .from("Owners_Table")
          .update({
            is_deleted: true,
            deleted_at: owner.deleted_at,
            deleted_by: owner.deleted_by,
            deletion_batch_id: owner.deletion_batch_id,
          })
          .eq("student_id", owner.student_id);

        if (rollbackError) {
          console.error("Owner restoration rollback failed:", rollbackError);
          setErrorMessage(
            "Restoration was incomplete and the owner could not be moved back to Trash. Please check the owner and linked items."
          );
        } else {
          setErrorMessage(
            error.message || "Linked items could not be restored. The owner remains in Trash."
          );
        }
      } else {
        setErrorMessage(error.message || "Unable to restore this owner.");
      }
    } finally {
      setBusyKey(null);
    }
  }

  const currentCount =
    activeTab === "items"
      ? filteredItems.length
      : filteredOwners.length;

  
  // Permanently delete one trashed item.
  async function permanentlyDeleteItem(item) {
    try {
      const { data: { user }, error: authError } =
        await supabase.auth.getUser();

      if (authError || !user) {
        throw new Error("Administrator session could not be verified.");
      }

      const { error } = await supabase.rpc(
        "permanently_delete_item",
        { p_item_code: item.item_code }
      );

      if (error) throw error;

      setNotice(
        `${item.item_name} was permanently deleted. Its audit log was saved.`
      );

      await loadTrash();
    } catch (error) {
      console.error("Permanent item deletion error:", error);
      setErrorMessage(
        error.message || "Unable to permanently delete this item."
      );
    } finally {
      setBusyKey(null);
    }
  }

  // Permanently delete an owner and their trashed linked items.
  async function permanentlyDeleteOwner(owner) {
    setBusyKey(`delete-owner-${owner.student_id}`);
    setNotice("");
    setErrorMessage("");

    try {
      const { data: { user }, error: authError } =
        await supabase.auth.getUser();

      if (authError || !user) {
        throw new Error("Administrator session could not be verified.");
      }

      const { data, error } = await supabase.rpc(
        "permanently_delete_owner",
        { p_student_id: owner.student_id }
      );

      if (error) throw error;

      setNotice(
        `${owner.name} and ${data?.deleted_items_count ?? 0} linked trashed item(s) were permanently deleted.`
      );

      await loadTrash();
    } catch (error) {
      console.error("Permanent owner deletion error:", error);
      setErrorMessage(
        error.message || "Unable to permanently delete this owner."
      );
    } finally {
      setBusyKey(null);
    }
  }

  // Empty both Trash sections.
  async function emptyTrash() {
    if (deletedItems.length === 0 && deletedOwners.length === 0) {
      setNotice("Trash is already empty.");
      return;
    }

    setBusyKey("empty-trash");
    setNotice("");
    setErrorMessage("");

    const failures = [];

    try {
      const { data: { user }, error: authError } =
        await supabase.auth.getUser();

      if (authError || !user) {
        throw new Error("Administrator session could not be verified.");
      }

      // Delete owners first. Their RPC also deletes linked trashed items.
      for (const owner of deletedOwners) {
        const { error } = await supabase.rpc(
          "permanently_delete_owner",
          { p_student_id: owner.student_id }
        );

        if (error) {
          failures.push(
            `${owner.name}: ${error.message}`
          );
        }
      }

      // Fetch remaining trashed items.
      // This includes items belonging to owners that could not be deleted.
      const { data: remainingItems, error: fetchError } =
        await supabase
          .from("Items_Table")
          .select("item_code, item_name")
          .eq("is_deleted", true);

      if (fetchError) throw fetchError;

      // Permanently delete remaining items individually.
      for (const item of remainingItems || []) {
        const { error } = await supabase.rpc(
          "permanently_delete_item",
          { p_item_code: item.item_code }
        );

        if (error) {
          failures.push(
            `${item.item_name} (${item.item_code}): ${error.message}`
          );
        }
      }

      await loadTrash();

      if (failures.length > 0) {
        setErrorMessage(
          `Some records could not be deleted:\n${failures.join("\n")}`
        );
        setNotice("Trash cleanup finished with some records remaining.");
      } else {
        setNotice(
          "Trash was successfully emptied. All permanent deletions were logged."
        );
      }
    } catch (error) {
      console.error("Empty Trash error:", error);
      setErrorMessage(
        error.message || "Unable to empty Trash."
      );

      await loadTrash();
    } finally {
      setBusyKey(null);
    }
  }

  function requestConfirmation({
    title,
    message,
    confirmText = "Confirm",
    danger = true,
    onConfirm,
  }) {
    setConfirmRequest({
      title,
      message,
      confirmText,
      danger,
      onConfirm,
    });
  }

  async function handleModalConfirm() {
    if (!confirmRequest?.onConfirm || busyKey) return;

    await confirmRequest.onConfirm();
    setConfirmRequest(null);
  }

  function closeConfirmModal() {
    if (busyKey) return;
    setConfirmRequest(null);
  }

  return (
    <AdminShell>
      <div className="trash-page">
        
        <div className="trash-heading">
          <div>
            <p className="trash-eyebrow">RECORD MANAGEMENT</p>
            <h1>Trash</h1>
            <p className="trash-subtitle">
              Restore or permanently delete items and owners.
            </p>
          </div>

          <div className="trash-heading-actions">
            <button
              type="button"
              className="trash-empty-trash-button"
              onClick={() =>
                requestConfirmation({
                  title: "Empty Trash?",
                  message: `You are about to permanently delete ${deletedOwners.length} owner(s) and ${deletedItems.length} trashed item(s). Linked items will be handled with their owners. Owners with active linked items cannot be deleted. This action cannot be undone.`,
                  confirmText: "Empty Trash",
                  danger: true,
                  onConfirm: emptyTrash,
                })
              }
              disabled={
                loading ||
                !!busyKey ||
                (deletedItems.length === 0 && deletedOwners.length === 0)
              }
            >
              {busyKey === "empty-trash" ? "Emptying..." : "Empty Trash"}
            </button>

            <button
              type="button"
              className="trash-refresh"
              onClick={loadTrash}
              disabled={loading || !!busyKey}
            >
              ↻ Refresh
            </button>
          </div>
        </div>

        <div className="trash-summary">
          <div className="trash-summary-card">
            <span>Deleted Items</span>
            <strong>{deletedItems.length}</strong>
          </div>

          <div className="trash-summary-card">
            <span>Deleted Owners</span>
            <strong>{deletedOwners.length}</strong>
          </div>
        </div>

        <div className="trash-toolbar">
          <div className="trash-tabs">
            <button
              type="button"
              className={activeTab === "items" ? "active" : ""}
              onClick={() => {
                setActiveTab("items");
                setSearch("");
              }}
            >
              Deleted Items ({deletedItems.length})
            </button>

            <button
              type="button"
              className={activeTab === "owners" ? "active" : ""}
              onClick={() => {
                setActiveTab("owners");
                setSearch("");
              }}
            >
              Deleted Owners ({deletedOwners.length})
            </button>
          </div>

          <input
            className="trash-search"
            type="search"
            placeholder={
              activeTab === "items"
                ? "Search item name, code, or owner..."
                : "Search owner name, ID, or email..."
            }
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>

        {notice && (
          <div className="trash-notice success">
            {notice}
          </div>
        )}

        {errorMessage && (
          <div className="trash-notice error">
            {errorMessage}
          </div>
        )}

        <section className="trash-content">
          <div className="trash-content-heading">
            <div>
              <h2>
                {activeTab === "items" ? "Deleted Items" : "Deleted Owners"}
              </h2>
              <p>{currentCount} record(s) found</p>
            </div>
          </div>

          {loading ? (
            <div className="trash-empty">Loading Trash...</div>
          ) : activeTab === "items" ? (
            filteredItems.length === 0 ? (
              <div className="trash-empty">
                <div className="trash-empty-icon">♻</div>
                <h3>No deleted items</h3>
                <p>Items moved to Trash will appear here.</p>
              </div>
            ) : (
              <div className="trash-table-wrap">
                <table className="trash-table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Item Code</th>
                      <th>Owner ID</th>
                      <th>Deleted On</th>
                      <th>Deleted By</th>
                      <th>Action</th>
                    </tr>
                  </thead>

                  <tbody>
                    {filteredItems.map((item) => {
                      const key = `item-${item.item_code}`;

                      return (
                        <tr key={item.item_code}>
                          <td>
                            <strong>{item.item_name}</strong>
                            <small>{item.status || "No status"}</small>
                          </td>
                          <td>{item.item_code}</td>
                          <td>{item.owner_id || "Unassigned"}</td>
                          <td>{formatDate(item.deleted_at)}</td>
                          <td>{item.deleted_by || "Unknown"}</td>
                          <td>
                            <div className="trash-row-actions">
                              <button
                                type="button"
                                className="trash-restore-button"
                                disabled={!!busyKey}
                                onClick={() =>
                                  requestConfirmation({
                                    title: "Restore Item?",
                                    message: `Are you sure you want to restore "${item.item_name}" (${item.item_code})?`,
                                    confirmText: "Restore Item",
                                    danger: false,
                                    onConfirm: () => restoreItem(item),
                                  })
                                }
                              >
                                {busyKey === key ? "Restoring..." : "↶ Restore"}
                              </button>

                              <button
                                type="button"
                                className="trash-permanent-button"
                                disabled={!!busyKey}
                                onClick={() =>
                                  requestConfirmation({
                                    title: "Permanently Delete Item?",
                                    message: `You are about to permanently delete "${item.item_name}" (${item.item_code}). This action cannot be undone.`,
                                    confirmText: "Delete Permanently",
                                    danger: true,
                                    onConfirm: () => permanentlyDeleteItem(item),
                                  })
                                }
                              >
                                {busyKey === `delete-item-${item.item_code}`
                                  ? "Deleting..."
                                  : "Delete Permanently"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          ) : filteredOwners.length === 0 ? (
            <div className="trash-empty">
              <div className="trash-empty-icon">♻</div>
              <h3>No deleted owners</h3>
              <p>Owners moved to Trash will appear here.</p>
            </div>
          ) : (
            <div className="trash-table-wrap">
              <table className="trash-table">
                <thead>
                  <tr>
                    <th>Owner</th>
                    <th>Student ID</th>
                    <th>Email</th>
                    <th>Contact</th>
                    <th>Deleted On</th>
                    <th>Deleted By</th>
                    <th>Action</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredOwners.map((owner) => {
                    const key = `owner-${owner.student_id}`;

                    return (
                      <tr key={owner.student_id}>
                        <td>
                          <strong>{owner.name}</strong>
                        </td>
                        <td>{owner.student_id}</td>
                        <td>{owner.owner_email || "—"}</td>
                        <td>{owner.contact || "—"}</td>
                        <td>{formatDate(owner.deleted_at)}</td>
                        <td>{owner.deleted_by || "Unknown"}</td>
                        <td>
                          <div className="trash-row-actions">
                            <button
                              type="button"
                              className="trash-restore-button"
                              disabled={!!busyKey}
                              onClick={() =>
                                requestConfirmation({
                                  title: "Restore Owner?",
                                  message: `Restore ${owner.name} (${owner.student_id}) and all items included in this owner's original deletion batch?`,
                                  confirmText: "Restore Owner",
                                  danger: false,
                                  onConfirm: () => restoreOwner(owner),
                                })
                              }
                            >
                              {busyKey === key ? "Restoring..." : "↶ Restore"}
                            </button>

                            <button
                              type="button"
                              className="trash-permanent-button"
                              disabled={!!busyKey}
                              onClick={() =>
                                requestConfirmation({
                                  title: "Permanently Delete Owner?",
                                  message: `Permanently delete ${owner.name} (${owner.student_id}) and all their linked trashed items? This action cannot be undone.`,
                                  confirmText: "Delete Permanently",
                                  danger: true,
                                  onConfirm: () => permanentlyDeleteOwner(owner),
                                })
                              }
                            >
                              {busyKey === `delete-owner-${owner.student_id}`
                                ? "Deleting..."
                                : "Delete Permanently"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <p className="trash-footnote">
          Restoring an owner also restores the items included in that owner's
          original deletion batch. Individual item restoration does not restore
          its owner.
        </p>
      </div>
      <ConfirmModal
          open={!!confirmRequest}
          title={confirmRequest?.title}
          message={confirmRequest?.message}
          confirmText={confirmRequest?.confirmText}
          danger={confirmRequest?.danger}
          busy={!!busyKey}
          onConfirm={handleModalConfirm}
          onCancel={closeConfirmModal}
        />
      </AdminShell>
  );
}

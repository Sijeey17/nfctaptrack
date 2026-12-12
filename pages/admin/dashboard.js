import ConfirmModal from "../../components/ConfirmModal";
import { logAdminAction } from "../../lib/auditLog";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/router";
import {
  FiPackage,
  FiUsers,
  FiAlertCircle,
  FiCheckCircle,
  FiSearch,
  FiLink,
  FiEdit2,
  FiTrash2,
  FiPlus,
  FiBell,
  FiX,
  FiCheck,
  FiMapPin,
  FiActivity,
  FiClock,
  FiExternalLink,
  FiArrowRight,
  FiFilter,
} from "react-icons/fi";

import supabase from "../../lib/supabase";
import AdminShell from "../../components/AdminShell";

const PAGE_SIZE = 10;
const SCAN_PAGE_SIZE = 5;

function formatDate(value) {
  if (!value) return "Unknown date";

  return new Date(value).toLocaleString([], {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getLocationLabel(status) {
  const labels = {
    shared: "Location shared",
    denied: "Permission denied",
    timeout: "Location timed out",
    unavailable: "Location unavailable",
    not_shared: "Not shared",
  };

  return labels[status] || "Location status unknown";
}

function getLocationClass(status) {
  if (status === "shared") return "success";
  if (status === "denied") return "warning";
  if (status === "timeout" || status === "unavailable") return "danger";
  return "neutral";
}

export default function Dashboard() {
  const router = useRouter();

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletingItem, setDeletingItem] = useState(false);

  const [items, setItems] = useState([]);
  const [owners, setOwners] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [recentScans, setRecentScans] = useState([]);

  // Recent NFC Activity pagination
  const [scanPage, setScanPage] = useState(1);
  const [scanTotal, setScanTotal] = useState(0);

  // Item Directory pagination
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [page, setPage] = useState(1);

  const [selected, setSelected] = useState(null);
  const [copied, setCopied] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [notificationFilter, setNotificationFilter] = useState("All");

  const [browserPermission, setBrowserPermission] = useState("default");

  const [loading, setLoading] = useState(true);
  const [loadingNotifications, setLoadingNotifications] = useState(true);
  const [loadingScans, setLoadingScans] = useState(true);

  // INITIALIZE DASHBOARD AND REALTIME LISTENERS
  useEffect(() => {
    let active = true;
    let notificationChannel;

    async function initializeDashboard() {
      try {
        if (typeof window !== "undefined" && "Notification" in window) {
          setBrowserPermission(Notification.permission);
        }

        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError || !user) {
          router.replace("/login");
          return;
        }

        const [itemsResult, ownersResult, notificationsResult] =
          await Promise.all([
            supabase
              .from("Items_Table")
              .select("*")
              .eq("is_deleted", false)
              .order("item_name"),

            supabase
              .from("Owners_Table")
              .select("*")
              .eq("is_deleted", false),

            supabase
              .from("Notifications")
              .select("*")
              .order("created_at", { ascending: false }),
          ]);

        if (!active) return;

        if (itemsResult.error) {
          console.error("Could not load items:", itemsResult.error);
        } else {
          setItems(itemsResult.data || []);
        }

        if (ownersResult.error) {
          console.error("Could not load owners:", ownersResult.error);
        } else {
          setOwners(ownersResult.data || []);
        }

        if (notificationsResult.error) {
          console.error(
            "Could not load notifications:",
            notificationsResult.error
          );
        } else {
          setNotifications(notificationsResult.data || []);
        }
      } catch (error) {
        console.error("Dashboard initialization error:", error);
      } finally {
        if (active) {
          setLoading(false);
          setLoadingNotifications(false);
        }
      }
    }

    initializeDashboard();

    // REALTIME NOTIFICATIONS AND NFC SCANS
    notificationChannel = supabase
      .channel("admin-dashboard-realtime")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "Notifications",
        },
        (payload) => {
          if (!active) return;

          if (payload.eventType === "INSERT") {
            const newNotification = payload.new;

            setNotifications((previous) => {
              if (
                previous.some((item) => item.id === newNotification.id)
              ) {
                return previous;
              }

              return [newNotification, ...previous];
            });

            if (
              typeof window !== "undefined" &&
              "Notification" in window &&
              Notification.permission === "granted"
            ) {
              new Notification("NFC TapTrack", {
                body:
                  newNotification.message ||
                  `New NFC scan: ${
                    newNotification.item_name || "Unknown item"
                  }`,
              });
            }
          }

          if (payload.eventType === "UPDATE") {
            setNotifications((previous) =>
              previous.map((item) =>
                item.id === payload.new.id ? payload.new : item
              )
            );
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "NFC_Scans",
        },
        (payload) => {
          if (!active) return;

          setScanPage(1);

          setRecentScans((previous) => {
            const updated = [
              payload.new,
              ...previous.filter((scan) => scan.id !== payload.new.id),
            ];

            return updated.slice(0, SCAN_PAGE_SIZE);
          });
        }
      )
      .subscribe();

    return () => {
      active = false;

      if (notificationChannel) {
        supabase.removeChannel(notificationChannel);
      }
    };
  }, [router]);

  // LOAD PAGINATED NFC SCANS
  useEffect(() => {
    let active = true;

    async function loadRecentScans() {
      setLoadingScans(true);

      const from = (scanPage - 1) * SCAN_PAGE_SIZE;
      const to = from + SCAN_PAGE_SIZE - 1;

      const { data, error, count } = await supabase
        .from("NFC_Scans")
        .select(
          "id, item_code, item_name, scanned_at, location_status, latitude, longitude, accuracy_meters",
          { count: "exact" }
        )
        .order("scanned_at", { ascending: false })
        .range(from, to);

      if (!active) return;

      if (error) {
        console.error("Could not load recent scans:", error);
      } else {
        setRecentScans(data || []);
        setScanTotal(count || 0);
      }

      setLoadingScans(false);
    }

    loadRecentScans();

    return () => {
      active = false;
    };
  }, [scanPage]);

  // DASHBOARD STATISTICS
  const lost = items.filter((item) => item.status === "Lost").length;
  const found = items.filter((item) => item.status === "Found").length;

  const unreadCount = notifications.filter(
    (notification) => !notification.is_read
  ).length;

  // FILTER ITEMS
  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase();

    return items.filter((item) => {
      const matchesSearch =
        !query ||
        String(item.item_name || "").toLowerCase().includes(query) ||
        String(item.item_code || "").toLowerCase().includes(query) ||
        String(item.owner_id || "").toLowerCase().includes(query);

      const matchesStatus =
        statusFilter === "All" || item.status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [items, search, statusFilter]);

  // ITEM DIRECTORY PAGINATION
  const totalPages = Math.max(
    1,
    Math.ceil(filteredItems.length / PAGE_SIZE)
  );

  const currentPage = Math.min(page, totalPages);

  const paginatedItems = filteredItems.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  // RECENT NFC ACTIVITY PAGINATION
  const totalScanPages = Math.max(
    1,
    Math.ceil(scanTotal / SCAN_PAGE_SIZE)
  );

  const currentScanPage = Math.min(scanPage, totalScanPages);

  // FILTER NOTIFICATIONS
  const filteredNotifications = useMemo(() => {
    if (notificationFilter === "Unread") {
      return notifications.filter((item) => !item.is_read);
    }

    if (notificationFilter === "Read") {
      return notifications.filter((item) => item.is_read);
    }

    return notifications;
  }, [notifications, notificationFilter]);

  // RESET ITEM DIRECTORY PAGE WHEN FILTERS CHANGE
  useEffect(() => {
    setPage(1);
  }, [search, statusFilter]);

  // MARK SINGLE NOTIFICATION AS READ
  async function markAsRead(id) {
    const { error } = await supabase
      .from("Notifications")
      .update({ is_read: true })
      .eq("id", id);

    if (error) {
      console.error("Could not mark notification as read:", error);
      return;
    }

    setNotifications((previous) =>
      previous.map((item) =>
        item.id === id ? { ...item, is_read: true } : item
      )
    );
  }

  // MARK ALL NOTIFICATIONS AS READ
  async function markAllAsRead() {
    const { error } = await supabase
      .from("Notifications")
      .update({ is_read: true })
      .eq("is_read", false);

    if (error) {
      console.error("Could not mark all notifications as read:", error);
      return;
    }

    setNotifications((previous) =>
      previous.map((item) => ({ ...item, is_read: true }))
    );
  }

  // ENABLE BROWSER NOTIFICATIONS
  async function enableBrowserNotifications() {
    if (typeof window === "undefined" || !("Notification" in window)) {
      alert("Your browser does not support notifications.");
      return;
    }

    const permission = await Notification.requestPermission();
    setBrowserPermission(permission);

    if (permission === "granted") {
      new Notification("NFC TapTrack", {
        body: "Browser notifications are now enabled!",
      });
    }
  }

  // DELETE ITEM
  function deleteItem(item) {
    setDeleteTarget(item);
  }

  async function confirmDeleteItem() {
    if (!deleteTarget || deletingItem) return;

    setDeletingItem(true);
    const item = deleteTarget;

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        throw new Error(
          "Your administrator session could not be verified."
        );
      }

      const deletionBatchId = crypto.randomUUID();

      const { data, error } = await supabase
        .from("Items_Table")
        .update({
          is_deleted: true,
          deleted_at: new Date().toISOString(),
          deleted_by: user.email || "Unknown administrator",
          deletion_batch_id: deletionBatchId,
        })
        .eq("item_code", item.item_code)
        .eq("is_deleted", false)
        .select("item_code");

      if (error) throw error;

      if (!data || data.length === 0) {
        throw new Error(
          "This item was not found or has already been deleted."
        );
      }

      const { error: logError } = await logAdminAction({
        action: "Deleted Item",
        entityType: "item",
        entityId: item.item_code,
        itemCode: item.item_code,
        details: {
          item_name: item.item_name,
          owner_id: item.owner_id,
          previous_status: item.status,
          deletion_batch_id: deletionBatchId,
          deletion_type: "soft_delete",
        },
      });

      if (logError) {
        console.error("Item deletion audit log failed:", logError);
      }

      setItems((previous) =>
        previous.filter((row) => row.item_code !== item.item_code)
      );

      setDeleteTarget(null);
    } catch (error) {
      console.error("Could not move item to Trash:", error);
      alert(error.message || "Unable to move this item to Trash.");
    } finally {
      setDeletingItem(false);
    }
  }

  // COPY NFC LINK
  async function copyLink() {
    if (!selected) return;

    const link = `${window.location.origin}/item/${selected.item_code}`;

    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);

      setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      console.error("Could not copy NFC link:", error);
      alert("Unable to copy the link. Please copy it manually.");
    }
  }

  function openNfcLink(item) {
    setSelected(item);
    setCopied(false);
  }

  function closeNfcLink() {
    setSelected(null);
    setCopied(false);
  }

  // ITEM STATUS BADGE
  function renderStatus(status) {
    const className =
      status === "Lost"
        ? "status-lost"
        : status === "Found"
        ? "status-found"
        : "";

    return (
      <span className={`status-badge ${className}`}>
        {status || "Unknown"}
      </span>
    );
  }

  return (
    <AdminShell>
      <div className="page-content dashboard-page">
        {/* PAGE HEADER */}
        <div className="page-heading dashboard-heading">
          <div>
            <p className="dashboard-eyebrow">NFC TAPTRACK / ADMIN</p>
            <h1>Dashboard</h1>
            <p className="dashboard-subtitle">
              Here's what's happening with your campus lost-and-found system.
            </p>
          </div>

          <div className="dashboard-heading-actions">
            <button
              className="button button-secondary dashboard-notification-button"
              onClick={() => setInboxOpen(true)}
              type="button"
            >
              <FiBell />
              <span>Notifications</span>

              {unreadCount > 0 && (
                <span className="dashboard-notification-count">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </button>

            <button
              className="button"
              onClick={() => router.push("/admin/add-item")}
              type="button"
            >
              <FiPlus />
              Add Item
            </button>
          </div>
        </div>

        {/* STATISTICS */}
        <section className="stats-grid dashboard-stats">
          <div className="stat-card">
            <div className="stat-icon">
              <FiPackage />
            </div>
            <div>
              <p>Total Items</p>
              <h2>{loading ? "—" : items.length}</h2>
              <span>Registered items</span>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon">
              <FiUsers />
            </div>
            <div>
              <p>Total Owners</p>
              <h2>{loading ? "—" : owners.length}</h2>
              <span>Registered owners</span>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon">
              <FiAlertCircle />
            </div>
            <div>
              <p>Lost Items</p>
              <h2>{loading ? "—" : lost}</h2>
              <span>Items reported lost</span>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon">
              <FiCheckCircle />
            </div>
            <div>
              <p>Found Items</p>
              <h2>{loading ? "—" : found}</h2>
              <span>Items marked found</span>
            </div>
          </div>
        </section>

        {/* QUICK ACTIONS */}
        <section className="dashboard-section">
          <div className="dashboard-section-heading">
            <div>
              <h2>Quick Actions</h2>
              <p>Jump straight to the tools you use most.</p>
            </div>
          </div>

          <div className="dashboard-quick-actions">
            <button
              className="dashboard-action-card"
              onClick={() => router.push("/admin/add-item")}
              type="button"
            >
              <span className="dashboard-action-icon">
                <FiPlus />
              </span>
              <span className="dashboard-action-copy">
                <strong>Add New Item</strong>
                <small>Register an item and create its NFC link</small>
              </span>
              <FiArrowRight className="dashboard-action-arrow" />
            </button>

            <button
              className="dashboard-action-card"
              onClick={() => router.push("/admin/owners")}
              type="button"
            >
              <span className="dashboard-action-icon">
                <FiUsers />
              </span>
              <span className="dashboard-action-copy">
                <strong>Manage Owners</strong>
                <small>View and manage registered owners</small>
              </span>
              <FiArrowRight className="dashboard-action-arrow" />
            </button>

            <button
              className="dashboard-action-card"
              onClick={() => router.push("/admin/scan-history")}
              type="button"
            >
              <span className="dashboard-action-icon">
                <FiMapPin />
              </span>
              <span className="dashboard-action-copy">
                <strong>GPS Scan History</strong>
                <small>Review NFC scans and shared locations</small>
              </span>
              <FiArrowRight className="dashboard-action-arrow" />
            </button>
          </div>
        </section>

        {/* RECENT NFC ACTIVITY */}
        <section className="panel dashboard-activity-panel">
          <div className="panel-head dashboard-panel-heading">
            <div>
              <div className="dashboard-heading-with-icon">
                <FiActivity />
                <h2>Recent NFC Activity</h2>
              </div>
              <p>Latest recorded scans from your NFC tags.</p>
            </div>

            <button
              className="button button-secondary button-small"
              onClick={() => router.push("/admin/scan-history")}
              type="button"
            >
              View Scan History <FiArrowRight />
            </button>
          </div>

          {loadingScans ? (
            <div className="dashboard-empty-state">
              <span className="dashboard-loading-dot" />
              Loading recent scans...
            </div>
          ) : recentScans.length === 0 ? (
            <div className="dashboard-empty-state">
              <FiActivity />
              <strong>No NFC scans yet</strong>
              <span>
                Once someone scans an NFC tag, the latest activity will appear
                here.
              </span>
            </div>
          ) : (
            <div className="dashboard-activity-list">
              {recentScans.map((scan) => {
                const hasCoordinates =
                  scan.latitude !== null &&
                  scan.latitude !== undefined &&
                  scan.longitude !== null &&
                  scan.longitude !== undefined;

                const mapsUrl = hasCoordinates
                  ? `https://www.google.com/maps?q=${encodeURIComponent(
                      `${scan.latitude},${scan.longitude}`
                    )}`
                  : null;

                return (
                  <div className="dashboard-activity-item" key={scan.id}>
                    <div className="dashboard-activity-icon">
                      <FiMapPin />
                    </div>

                    <div className="dashboard-activity-main">
                      <strong>{scan.item_name || "Unnamed item"}</strong>

                      <span className="dashboard-activity-code">
                        Item Code: {scan.item_code || "—"}
                      </span>

                      <span className="dashboard-activity-date">
                        <FiClock /> {formatDate(scan.scanned_at)}
                      </span>
                    </div>

                    <div className="dashboard-activity-meta">
                      <span
                        className={`dashboard-location-status ${getLocationClass(
                          scan.location_status
                        )}`}
                      >
                        {getLocationLabel(scan.location_status)}
                      </span>

                      {mapsUrl ? (
                        <a
                          className="dashboard-map-link"
                          href={mapsUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          View location <FiExternalLink />
                        </a>
                      ) : (
                        <span className="dashboard-no-location">
                          No coordinates
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* RECENT SCAN PAGINATION */}
          {!loadingScans && scanTotal > 0 && (
            <div className="pagination dashboard-pagination dashboard-scan-pagination">
              <span>
                Showing {(currentScanPage - 1) * SCAN_PAGE_SIZE + 1}–
                {Math.min(currentScanPage * SCAN_PAGE_SIZE, scanTotal)} of{" "}
                {scanTotal} scans
              </span>

              <div>
                <button
                  type="button"
                  className="button button-secondary button-small"
                  disabled={currentScanPage <= 1}
                  onClick={() =>
                    setScanPage((value) => Math.max(1, value - 1))
                  }
                >
                  Previous
                </button>

                <span className="dashboard-page-number">
                  {currentScanPage} / {totalScanPages}
                </span>

                <button
                  type="button"
                  className="button button-secondary button-small"
                  disabled={currentScanPage >= totalScanPages}
                  onClick={() =>
                    setScanPage((value) =>
                      Math.min(totalScanPages, value + 1)
                    )
                  }
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </section>

        {/* ITEM DIRECTORY */}
        <section className="panel dashboard-items-panel">
          <div className="panel-head dashboard-panel-heading">
            <div>
              <h2>Item Directory</h2>
              <p>
                Search, manage, and generate NFC links for registered items.
              </p>
            </div>

            <span className="dashboard-item-total">
              {filteredItems.length}{" "}
              {filteredItems.length === 1 ? "item" : "items"}
            </span>
          </div>

          <div className="dashboard-directory-toolbar">
            <div className="search-box dashboard-search">
              <FiSearch />

              <input
                type="text"
                placeholder="Search item name, code, or owner ID..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />

              {search && (
                <button
                  type="button"
                  className="dashboard-clear-search"
                  onClick={() => setSearch("")}
                  aria-label="Clear search"
                >
                  <FiX />
                </button>
              )}
            </div>

            <div className="dashboard-status-filters">
              <FiFilter />

              {[
                "All",
                ...new Set(
                  items.map((item) => item.status).filter(Boolean)
                ),
              ].map((status) => (
                <button
                  type="button"
                  key={status}
                  className={
                    statusFilter === status
                      ? "dashboard-filter-button active"
                      : "dashboard-filter-button"
                  }
                  onClick={() => setStatusFilter(status)}
                >
                  {status}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="dashboard-empty-state">Loading items...</div>
          ) : filteredItems.length === 0 ? (
            <div className="dashboard-empty-state">
              <FiPackage />
              <strong>No items found</strong>
              <span>Try changing your search or status filter.</span>
            </div>
          ) : (
            <>
              <div className="table-container dashboard-table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Item Code</th>
                      <th>Owner ID</th>
                      <th>Status</th>
                      <th className="dashboard-actions-heading">Actions</th>
                    </tr>
                  </thead>

                  <tbody>
                    {paginatedItems.map((item) => (
                      <tr key={item.item_code}>
                        <td>
                          <strong>{item.item_name || "Unnamed item"}</strong>
                        </td>

                        <td>{item.item_code}</td>
                        <td>{item.owner_id || "—"}</td>
                        <td>{renderStatus(item.status)}</td>

                        <td>
                          <div className="dashboard-item-actions">
                            <button
                              type="button"
                              className="action-button"
                              title="Edit item"
                              onClick={() =>
                                router.push(
                                  `/admin/edit/${encodeURIComponent(
                                    item.item_code
                                  )}`
                                )
                              }
                            >
                              <FiEdit2 />
                            </button>

                            <button
                              type="button"
                              className="action-button"
                              title="Copy NFC link"
                              onClick={() => openNfcLink(item)}
                            >
                              <FiLink />
                            </button>

                            <button
                              type="button"
                              className="action-button danger"
                              title="Delete item"
                              onClick={() => deleteItem(item)}
                            >
                              <FiTrash2 />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* ITEM DIRECTORY PAGINATION */}
              <div className="pagination dashboard-pagination">
                <span>
                  Showing {(currentPage - 1) * PAGE_SIZE + 1}–
                  {Math.min(currentPage * PAGE_SIZE, filteredItems.length)} of{" "}
                  {filteredItems.length}
                </span>

                <div>
                  <button
                    type="button"
                    className="button button-secondary button-small"
                    disabled={currentPage <= 1}
                    onClick={() =>
                      setPage((value) => Math.max(1, value - 1))
                    }
                  >
                    Previous
                  </button>

                  <span className="dashboard-page-number">
                    {currentPage} / {totalPages}
                  </span>

                  <button
                    type="button"
                    className="button button-secondary button-small"
                    disabled={currentPage >= totalPages}
                    onClick={() =>
                      setPage((value) =>
                        Math.min(totalPages, value + 1)
                      )
                    }
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      {/* NFC LINK MODAL */}
      {selected && (
        <div className="modal-overlay" onClick={closeNfcLink}>
          <div
            className="modal dashboard-nfc-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="modal-close"
              onClick={closeNfcLink}
              aria-label="Close"
            >
              <FiX />
            </button>

            <div className="dashboard-modal-icon">
              <FiLink />
            </div>

            <h2>NFC Item Link</h2>
            <p>Copy this link and write it to your NFC sticker.</p>

            <div className="dashboard-nfc-item-details">
              <span>Item Name</span>
              <strong>{selected.item_name}</strong>

              <span>Item Code</span>
              <strong>{selected.item_code}</strong>
            </div>

            <div className="dashboard-copy-link">
              <span>
                {typeof window !== "undefined"
                  ? `${window.location.origin}/item/${selected.item_code}`
                  : `/item/${selected.item_code}`}
              </span>

              <button type="button" onClick={copyLink}>
                {copied ? <FiCheck /> : <FiLink />}
                {copied ? "Copied!" : "Copy"}
              </button>
            </div>

            <p className="dashboard-modal-note">
              Anyone who scans this link can view the item's public NFC page.
            </p>
          </div>
        </div>
      )}

      {/* NOTIFICATION INBOX */}
      {inboxOpen && (
        <div
          className="modal-overlay"
          onClick={() => setInboxOpen(false)}
        >
          <div
            className="modal dashboard-inbox-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="dashboard-inbox-header">
              <div>
                <h2>Notifications</h2>
                <p>
                  {unreadCount} unread{" "}
                  {unreadCount === 1 ? "notification" : "notifications"}
                </p>
              </div>

              <button
                type="button"
                className="modal-close"
                onClick={() => setInboxOpen(false)}
                aria-label="Close notifications"
              >
                <FiX />
              </button>
            </div>

            <div className="dashboard-browser-alert">
              <div>
                <strong>Browser notifications</strong>
                <span>
                  Get alerts when new NFC scans are recorded while this
                  dashboard is open.
                </span>
              </div>

              {browserPermission === "granted" ? (
                <span className="dashboard-permission-enabled">
                  <FiCheck /> Enabled
                </span>
              ) : (
                <button
                  type="button"
                  className="button button-secondary button-small"
                  onClick={enableBrowserNotifications}
                >
                  Enable
                </button>
              )}
            </div>

            <div className="dashboard-inbox-toolbar">
              <div className="dashboard-status-filters">
                {["All", "Unread", "Read"].map((filter) => (
                  <button
                    type="button"
                    key={filter}
                    className={
                      notificationFilter === filter
                        ? "dashboard-filter-button active"
                        : "dashboard-filter-button"
                    }
                    onClick={() => setNotificationFilter(filter)}
                  >
                    {filter}
                  </button>
                ))}
              </div>

              {unreadCount > 0 && (
                <button
                  type="button"
                  className="dashboard-mark-all"
                  onClick={markAllAsRead}
                >
                  <FiCheck /> Mark all read
                </button>
              )}
            </div>

            <div className="dashboard-notification-list">
              {loadingNotifications ? (
                <div className="dashboard-empty-state">
                  Loading notifications...
                </div>
              ) : filteredNotifications.length === 0 ? (
                <div className="dashboard-empty-state">
                  <FiBell />
                  <strong>You're all caught up</strong>
                  <span>No notifications in this category.</span>
                </div>
              ) : (
                filteredNotifications.map((notification) => (
                  <div
                    className={`dashboard-notification-item ${
                      !notification.is_read ? "unread" : ""
                    }`}
                    key={notification.id}
                  >
                    <div className="dashboard-notification-icon">
                      <FiBell />
                    </div>

                    <div className="dashboard-notification-copy">
                      <strong>
                        {notification.item_name ||
                          "NFC Scan Notification"}
                      </strong>

                      <p>
                        {notification.message ||
                          "A new NFC scan was recorded."}
                      </p>

                      <span>
                        {formatDate(notification.created_at)}
                      </span>
                    </div>

                    {!notification.is_read && (
                      <button
                        type="button"
                        className="dashboard-mark-read"
                        onClick={() => markAsRead(notification.id)}
                        title="Mark as read"
                        aria-label="Mark notification as read"
                      >
                        <FiCheck />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION */}
      <ConfirmModal
        open={!!deleteTarget}
        title="Move this item to Trash?"
        message={
          deleteTarget
            ? `Move "${deleteTarget.item_name}" (Item Code: ${deleteTarget.item_code}) to Trash? You can restore it later.`
            : ""
        }
        confirmText="Move to Trash"
        cancelText="Cancel"
        danger
        busy={deletingItem}
        onCancel={() =>
          !deletingItem && setDeleteTarget(null)
        }
        onConfirm={confirmDeleteItem}
      />
    </AdminShell>
  );
}
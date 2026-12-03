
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
  FiMapPin
} from "react-icons/fi";

import supabase from "../../lib/supabase";
import AdminShell from "../../components/AdminShell";

const PAGE_SIZE = 10;

function badge(status = "") {
  return `status-pill status-${status.toLowerCase()}`;
}

function formatDate(date) {
  return new Date(date).toLocaleString([], {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });
}

export default function Dashboard() {
  const router = useRouter();

  const [items, setItems] = useState([]);
  const [owners, setOwners] = useState([]);
  const [notifications, setNotifications] = useState([]);

  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [copied, setCopied] = useState(false);

  // Notification states
  const [inboxOpen, setInboxOpen] = useState(false);
  const [notificationFilter, setNotificationFilter] = useState("All");
  const [browserPermission, setBrowserPermission] = useState("default");

  const [loadingNotifications, setLoadingNotifications] = useState(true);

  // Load browser notification permission
  useEffect(() => {
    if ("Notification" in window) {
      setBrowserPermission(Notification.permission);
    }
  }, []);

  // Load dashboard data and subscribe to live notifications
  useEffect(() => {
    let notificationChannel;

    async function initializeDashboard() {
      const {
        data: { user }
      } = await supabase.auth.getUser();

      if (!user) {
        router.push("/login");
        return;
      }

      const [itemsResult, ownersResult, notificationsResult] =
        await Promise.all([
          supabase.from("Items_Table").select("*"),

          supabase.from("Owners_Table").select("student_id"),

          supabase
            .from("Notifications")
            .select("*")
            .order("created_at", { ascending: false })
        ]);

      setItems(itemsResult.data || []);
      setOwners(ownersResult.data || []);
      setNotifications(notificationsResult.data || []);
      setLoadingNotifications(false);

      if (itemsResult.error) {
        console.error("Items loading error:", itemsResult.error);
      }

      if (ownersResult.error) {
        console.error("Owners loading error:", ownersResult.error);
      }

      if (notificationsResult.error) {
        console.error(
          "Notifications loading error:",
          notificationsResult.error
        );
      }

      // Listen for new notifications and read-status changes
      notificationChannel = supabase
        .channel("admin-notifications")
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "Notifications"
          },
          (payload) => {
            if (payload.eventType === "INSERT") {
              const newNotification = payload.new;

              setNotifications((previous) => {
                // Prevent duplicate entries
                if (
                  previous.some(
                    (notification) =>
                      notification.id === newNotification.id
                  )
                ) {
                  return previous;
                }

                return [newNotification, ...previous];
              });

              // Show browser alert for new NFC scans
              if (
                "Notification" in window &&
                Notification.permission === "granted"
              ) {
                try {
                  const alert = new Notification("NFC TapTrack", {
                    body: newNotification.message,
                    icon: "/taptrack-icon.svg",
                    tag: `nfc-${newNotification.id}`
                  });

                  alert.onclick = () => {
                    window.focus();
                    setInboxOpen(true);
                    alert.close();
                  };
                } catch (error) {
                  console.error(
                    "Browser notification error:",
                    error
                  );
                }
              }
            }

            if (payload.eventType === "UPDATE") {
              setNotifications((previous) =>
                previous.map((notification) =>
                  notification.id === payload.new.id
                    ? payload.new
                    : notification
                )
              );
            }
          }
        )
        .subscribe((status) => {
          console.log("Notification subscription:", status);
        });
    }

    initializeDashboard();

    return () => {
      if (notificationChannel) {
        supabase.removeChannel(notificationChannel);
      }
    };
  }, [router]);

  // Notification calculations
  const unreadCount = notifications.filter(
    (notification) => !notification.is_read
  ).length;

  const filteredNotifications = notifications.filter((notification) => {
    if (notificationFilter === "Unread") {
      return !notification.is_read;
    }

    if (notificationFilter === "Read") {
      return notification.is_read;
    }

    return true;
  });

  // Mark one notification as read
  async function markAsRead(id) {
    const { error } = await supabase
      .from("Notifications")
      .update({ is_read: true })
      .eq("id", id);

    if (error) {
      console.error("Could not mark notification as read:", error);
      window.alert("Could not update notification. Please try again.");
      return;
    }

    setNotifications((previous) =>
      previous.map((notification) =>
        notification.id === id
          ? { ...notification, is_read: true }
          : notification
      )
    );
  }

  // Mark every unread notification as read
  async function markAllAsRead() {
    if (unreadCount === 0) return;

    const { error } = await supabase
      .from("Notifications")
      .update({ is_read: true })
      .eq("is_read", false);

    if (error) {
      console.error("Could not mark all as read:", error);
      window.alert("Could not update notifications. Please try again.");
      return;
    }

    setNotifications((previous) =>
      previous.map((notification) => ({
        ...notification,
        is_read: true
      }))
    );
  }

  // Request permission for browser notifications
  async function enableBrowserNotifications() {
    if (!("Notification" in window)) {
      window.alert(
        "Your browser does not support desktop notifications."
      );
      return;
    }

    try {
      const permission = await Notification.requestPermission();
      setBrowserPermission(permission);

      if (permission === "granted") {
        new Notification("NFC TapTrack", {
          body: "Browser notifications are now enabled!",
          icon: "/taptrack-icon.svg"
        });
      }
    } catch (error) {
      console.error("Notification permission error:", error);
    }
  }

  // Delete item
  async function deleteItem(code) {
    if (!window.confirm(`Delete item ${code}?`)) return;

    const { error } = await supabase
      .from("Items_Table")
      .delete()
      .eq("item_code", code);

    if (error) {
      window.alert("Could not delete the item. Please try again.");
      return;
    }

    const {
      data: { user }
    } = await supabase.auth.getUser();

    await supabase.from("Logs_Table").insert([
      {
        action: "Deleted Item",
        item_code: code,
        admin_email: user?.email
      }
    ]);

    setItems((rows) =>
      rows.filter((item) => item.item_code !== code)
    );
  }

  // Copy NFC link
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/item/${selected.item_code}`
      );

      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      window.alert("Could not copy the link. Please copy it manually.");
    }
  }

  // Existing dashboard calculations
  const filtered = useMemo(
    () =>
      items.filter((item) =>
        [item.item_name, item.item_code, item.owner_id].some((value) =>
          String(value || "")
            .toLowerCase()
            .includes(search.toLowerCase())
        )
      ),
    [items, search]
  );

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));

  const visible = filtered.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE
  );

  const lost = items.filter((item) => item.status === "Lost").length;
  const found = items.filter((item) => item.status === "Found").length;

  return (
    <AdminShell>
      <div className="page-content">
        {/* PAGE HEADER */}
        <div className="page-heading">
          <div>
            <div className="eyebrow">Good day, administrator</div>
            <h1 className="page-title">Overview</h1>
            <p className="page-subtitle">
              A clear view of registered belongings and their current status.
            </p>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              flexWrap: "wrap"
            }}
          >
            {/* NOTIFICATION BELL */}
            <button
              type="button"
              onClick={() => setInboxOpen(true)}
              aria-label={`Notifications, ${unreadCount} unread`}
              title="Open notification inbox"
              style={{
                position: "relative",
                width: 46,
                height: 46,
                borderRadius: 12,
                border: "1px solid var(--border, #dce5df)",
                background: "var(--surface, #fff)",
                color: "var(--text, #183b2b)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                fontSize: 20
              }}
            >
              <FiBell />

              {unreadCount > 0 && (
                <span
                  style={{
                    position: "absolute",
                    top: -7,
                    right: -7,
                    minWidth: 20,
                    height: 20,
                    padding: "0 5px",
                    borderRadius: 20,
                    background: "#dc3545",
                    color: "#fff",
                    fontSize: 11,
                    fontWeight: 700,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    border: "2px solid #fff"
                  }}
                >
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </button>

            <button
              className="button"
              onClick={() => router.push("/admin/scan-history")}
            >
              <FiMapPin /> GPS Scan History
            </button>

            <button
              className="button button-primary"
              onClick={() => router.push("/admin/add-item")}
            >
              <FiPlus /> Register an item
            </button>
          </div>
        </div>

        {/* STATISTICS */}
        <div className="stats-grid">
          {[
            [
              "Registered items",
              items.length,
              <FiPackage key="items" />,
              "Across all item statuses"
            ],
            [
              "Known owners",
              owners.length,
              <FiUsers key="owners" />,
              "In the owner directory"
            ],
            [
              "Reported lost",
              lost,
              <FiAlertCircle key="lost" />,
              "Items needing attention"
            ],
            [
              "Marked found",
              found,
              <FiCheckCircle key="found" />,
              "Items already recovered"
            ]
          ].map(([label, value, icon, note]) => (
            <div className="stat-card" key={label}>
              <div className="stat-top">
                <span>{label}</span>
                <span className="stat-icon">{icon}</span>
              </div>

              <div className="stat-value">{value}</div>
              <div className="stat-note">{note}</div>
            </div>
          ))}
        </div>

        {/* ITEM DIRECTORY */}
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2 className="panel-title">Item directory</h2>
              <p className="panel-description">
                Search records, update status, or open the NFC link for a tag.
              </p>
            </div>

            <div className="toolbar">
              <div className="search-box">
                <FiSearch className="search-symbol" />

                <input
                  aria-label="Search items"
                  placeholder="Search name, code, or owner ID"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                />
              </div>
            </div>
          </div>

          <div className="panel-table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Item code</th>
                  <th>Owner ID</th>
                  <th>Status</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>

              <tbody>
                {visible.map((item) => (
                  <tr key={item.item_code}>
                    <td>
                      <span className="item-name">
                        {item.item_name || "Unnamed item"}
                      </span>
                      <span className="cell-sub">Registered item</span>
                    </td>

                    <td className="mono">{item.item_code}</td>

                    <td className="mono">{item.owner_id || "—"}</td>

                    <td>
                      <span className={badge(item.status)}>
                        {item.status || "Unknown"}
                      </span>
                    </td>

                    <td>
                      <div className="actions">
                        <button
                          className="button button-small"
                          title="Edit item"
                          onClick={() =>
                            router.push(`/admin/edit/${item.item_code}`)
                          }
                        >
                          <FiEdit2 /> Edit
                        </button>

                        <button
                          className="button button-small"
                          title="NFC link"
                          onClick={() => setSelected(item)}
                        >
                          <FiLink /> NFC link
                        </button>

                        <button
                          className="button button-small button-danger"
                          title="Delete item"
                          onClick={() => deleteItem(item.item_code)}
                        >
                          <FiTrash2 />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {visible.length === 0 && (
              <div className="table-empty">
                {items.length
                  ? "No items match your search."
                  : "No items have been registered yet. Add your first item to get started."}
              </div>
            )}
          </div>

          {filtered.length > 0 && (
            <div className="pagination">
              <span>
                Showing {Math.min(filtered.length, (page - 1) * PAGE_SIZE + 1)}
                –{Math.min(page * PAGE_SIZE, filtered.length)} of{" "}
                {filtered.length} items
              </span>

              <div className="page-numbers">
                <button
                  disabled={page === 1}
                  onClick={() => setPage(page - 1)}
                >
                  Previous
                </button>

                <button className="current">
                  {page} / {pages}
                </button>

                <button
                  disabled={page === pages}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </section>

        {/* NFC LINK MODAL */}
        {selected && (
          <div
            className="modal-backdrop"
            onClick={() => setSelected(null)}
          >
            <section className="modal" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <div>
                  <div className="eyebrow">Tag destination</div>
                  <h2>NFC link</h2>
                </div>

                <button
                  className="modal-close"
                  onClick={() => setSelected(null)}
                  aria-label="Close"
                >
                  ×
                </button>
              </div>

              <p className="page-subtitle">
                Write this link to the NFC tag for{" "}
                <strong>{selected.item_name}</strong>.
              </p>

              <div className="link-field">
                {typeof window !== "undefined"
                  ? window.location.origin
                  : ""}
                /item/{selected.item_code}
              </div>

              <div
                className="form-actions"
                style={{ border: 0, margin: 0, padding: 0 }}
              >
                <button
                  className="button"
                  onClick={() => setSelected(null)}
                >
                  Close
                </button>

                <button
                  className="button button-primary"
                  onClick={copyLink}
                >
                  <FiLink />
                  {copied ? "Copied" : "Copy link"}
                </button>
              </div>
            </section>
          </div>
        )}

        {/* NOTIFICATION INBOX */}
        {inboxOpen && (
          <div
            className="modal-backdrop"
            onClick={() => setInboxOpen(false)}
            style={{ zIndex: 1000 }}
          >
            <section
              className="modal"
              onClick={(event) => event.stopPropagation()}
              style={{
                width: "min(650px, 94vw)",
                maxWidth: 650,
                maxHeight: "85vh",
                display: "flex",
                flexDirection: "column",
                overflow: "hidden"
              }}
            >
              {/* INBOX HEADER */}
              <div className="modal-header">
                <div>
                  <div className="eyebrow">NFC activity center</div>

                  <h2
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 9
                    }}
                  >
                    <FiBell />
                    Notifications
                  </h2>

                  <p className="page-subtitle">
                    {unreadCount} unread notification
                    {unreadCount !== 1 ? "s" : ""}
                  </p>
                </div>

                <button
                  className="modal-close"
                  onClick={() => setInboxOpen(false)}
                  aria-label="Close inbox"
                >
                  <FiX />
                </button>
              </div>

              {/* BROWSER ALERT SETTINGS */}
              <div
                style={{
                  padding: "12px 0",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                  flexWrap: "wrap",
                  borderBottom: "1px solid var(--border, #e1e8e3)"
                }}
              >
                <div>
                  <strong style={{ fontSize: 13 }}>
                    Browser notifications
                  </strong>

                  <div
                    style={{
                      fontSize: 11,
                      color: "#84918a",
                      marginTop: 3
                    }}
                  >
                    {browserPermission === "granted"
                      ? "Browser alerts are enabled."
                      : browserPermission === "denied"
                      ? "Notifications are blocked in your browser settings."
                      : "Enable alerts when someone scans an NFC tag."}
                  </div>
                </div>

                {browserPermission !== "granted" &&
                  browserPermission !== "denied" && (
                    <button
                      className="button button-small button-primary"
                      onClick={enableBrowserNotifications}
                    >
                      Enable alerts
                    </button>
                  )}

                {browserPermission === "granted" && (
                  <span
                    style={{
                      fontSize: 12,
                      color: "#16834f",
                      fontWeight: 700
                    }}
                  >
                    <FiCheck
                      style={{
                        verticalAlign: "middle",
                        marginRight: 4
                      }}
                    />
                    Enabled
                  </span>
                )}
              </div>

              {/* FILTERS AND MARK ALL */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                  padding: "14px 0",
                  flexWrap: "wrap"
                }}
              >
                <div style={{ display: "flex", gap: 7 }}>
                  {["All", "Unread", "Read"].map((filter) => (
                    <button
                      key={filter}
                      onClick={() => setNotificationFilter(filter)}
                      style={{
                        padding: "7px 13px",
                        borderRadius: 8,
                        border:
                          notificationFilter === filter
                            ? "1px solid #198754"
                            : "1px solid var(--border, #dce5df)",
                        background:
                          notificationFilter === filter
                            ? "#198754"
                            : "transparent",
                        color:
                          notificationFilter === filter ? "#fff" : "inherit",
                        cursor: "pointer",
                        fontSize: 12,
                        fontWeight: 600
                      }}
                    >
                      {filter}
                    </button>
                  ))}
                </div>

                {unreadCount > 0 && (
                  <button
                    onClick={markAllAsRead}
                    style={{
                      border: 0,
                      background: "transparent",
                      color: "#198754",
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: "pointer"
                    }}
                  >
                    Mark all as read
                  </button>
                )}
              </div>

              {/* NOTIFICATION LIST */}
              <div
                style={{
                  overflowY: "auto",
                  minHeight: 180,
                  paddingRight: 3
                }}
              >
                {loadingNotifications ? (
                  <div className="table-empty">
                    Loading notifications...
                  </div>
                ) : filteredNotifications.length === 0 ? (
                  <div
                    style={{
                      textAlign: "center",
                      padding: "45px 15px",
                      color: "#87938b"
                    }}
                  >
                    <FiBell size={34} style={{ marginBottom: 12 }} />

                    <h3 style={{ margin: "0 0 7px", color: "inherit" }}>
                      No notifications
                    </h3>

                    <p style={{ fontSize: 12, margin: 0 }}>
                      {notificationFilter === "All"
                        ? "NFC scan notifications will appear here."
                        : `You have no ${notificationFilter.toLowerCase()} notifications.`}
                    </p>
                  </div>
                ) : (
                  <div style={{ display: "grid", gap: 9 }}>
                    {filteredNotifications.map((notification) => (
                      <div
                        key={notification.id}
                        style={{
                          display: "flex",
                          alignItems: "flex-start",
                          gap: 12,
                          padding: 14,
                          borderRadius: 11,
                          border: "1px solid var(--border, #e1e8e3)",
                          background: notification.is_read
                            ? "transparent"
                            : "rgba(25, 135, 84, 0.07)"
                        }}
                      >
                        <div
                          style={{
                            width: 37,
                            height: 37,
                            minWidth: 37,
                            borderRadius: 10,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            background: "rgba(25, 135, 84, 0.12)",
                            color: "#198754"
                          }}
                        >
                          <FiPackage size={18} />
                        </div>

                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 7,
                              flexWrap: "wrap"
                            }}
                          >
                            <strong style={{ fontSize: 13 }}>
                              {notification.item_name}
                            </strong>

                            {!notification.is_read && (
                              <span
                                style={{
                                  width: 7,
                                  height: 7,
                                  borderRadius: "50%",
                                  background: "#198754"
                                }}
                              />
                            )}
                          </div>

                          <p
                            style={{
                              fontSize: 12,
                              lineHeight: 1.5,
                              color: "var(--muted, #84918a)",
                              margin: "5px 0"
                            }}
                          >
                            {notification.message}
                          </p>

                          <div
                            style={{
                              fontSize: 11,
                              color: "#89958e"
                            }}
                          >
                            Item code: {notification.item_code}
                          </div>

                          <div
                            style={{
                              fontSize: 10,
                              color: "#89958e",
                              marginTop: 4
                            }}
                          >
                            {formatDate(notification.created_at)}
                          </div>
                        </div>

                        {!notification.is_read && (
                          <button
                            onClick={() => markAsRead(notification.id)}
                            title="Mark as read"
                            aria-label="Mark notification as read"
                            style={{
                              border: "1px solid var(--border, #dce5df)",
                              borderRadius: 8,
                              background: "transparent",
                              padding: 8,
                              cursor: "pointer",
                              color: "#198754"
                            }}
                          >
                            <FiCheck />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* INBOX FOOTER */}
              <div
                style={{
                  borderTop: "1px solid var(--border, #e1e8e3)",
                  marginTop: 12,
                  paddingTop: 12,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center"
                }}
              >
                <span style={{ fontSize: 11, color: "#87938b" }}>
                  {notifications.length} total notifications
                </span>

                <button
                  className="button button-small"
                  onClick={() => setInboxOpen(false)}
                >
                  Close inbox
                </button>
              </div>
            </section>
          </div>
        )}
      </div>
    </AdminShell>
  );
}

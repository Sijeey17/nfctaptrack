import { useEffect, useMemo, useState } from "react";
import {
  FiActivity,
  FiSearch,
  FiRefreshCw,
  FiClock,
} from "react-icons/fi";

import supabase from "../../lib/supabase";
import AdminShell from "../../components/AdminShell";

const PAGE_SIZE = 10;

function formatLogDate(value) {
  if (!value) return "Unknown date";

  return new Date(value).toLocaleString([], {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function LogsPage() {
  const [logs, setLogs] = useState([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadLogs() {
    setLoading(true);
    setError("");

    const { data, error: queryError } = await supabase
      .from("Logs_Table")
      .select("*")
      .order("created_at", { ascending: false });

    if (queryError) {
      console.error("Could not load audit logs:", queryError);
      setError("Unable to load activity history.");
    } else {
      setLogs(data || []);
    }

    setLoading(false);
  }

  useEffect(() => {
    loadLogs();
  }, []);

  const filteredLogs = useMemo(() => {
    const query = search.trim().toLowerCase();

    return logs.filter((log) => {
      const matchesSearch =
        !query ||
        [
          log.action,
          log.admin_email,
          log.item_code,
          log.entity_type,
          log.entity_id,
          JSON.stringify(log.details || {}),
        ].some((value) => String(value || "").toLowerCase().includes(query));

      const matchesFilter =
        filter === "All" ||
        String(log.entity_type || "").toLowerCase() === filter.toLowerCase();

      return matchesSearch && matchesFilter;
    });
  }, [logs, search, filter]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);

  const visibleLogs = filteredLogs.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  function getDetails(log) {
    const details = log.details || {};

    if (details.reason === "inactivity_timeout") {
      return "Administrator session ended after inactivity.";
    }

    if (details.item_name) {
      return `Item: ${details.item_name}`;
    }

    if (details.owner_name) {
      return `Owner: ${details.owner_name}`;
    }

    if (Array.isArray(details.deleted_items)) {
      return `${details.deleted_items.length} linked item(s) deleted`;
    }

    return log.entity_id || log.item_code || "—";
  }

  return (
    <AdminShell>
      <div className="page-content">
        <div className="page-heading">
          <div>
            <div className="eyebrow">ADMINISTRATION</div>
            <h1 className="page-title">Activity Logs</h1>
            <p className="page-subtitle">
              Review administrator actions and changes made in NFC TapTrack.
            </p>
          </div>

          <button
            type="button"
            className="button button-secondary"
            onClick={loadLogs}
            disabled={loading}
          >
            <FiRefreshCw />
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>

        <section className="panel">
          <div className="panel-head">
            <div>
              <h2 className="panel-title">Audit History</h2>
              <p className="panel-description">
                {filteredLogs.length} recorded activities
              </p>
            </div>
          </div>

          <div className="logs-toolbar">
            <div className="search-box">
              <FiSearch className="search-symbol" />
              <input
                aria-label="Search activity logs"
                placeholder="Search action, admin, item, or owner..."
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
              />
            </div>

            <div className="dashboard-status-filters">
              {["All", "item", "owner", "admin"].map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`dashboard-filter-button ${
                    filter === value ? "active" : ""
                  }`}
                  onClick={() => {
                    setFilter(value);
                    setPage(1);
                  }}
                >
                  {value === "All"
                    ? "All"
                    : value.charAt(0).toUpperCase() + value.slice(1)}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="notice error" role="alert">
              {error}
            </div>
          )}

          {loading ? (
            <div className="table-empty">Loading activity history...</div>
          ) : visibleLogs.length === 0 ? (
            <div className="table-empty">
              <FiActivity />
              <p>No activity records found.</p>
            </div>
          ) : (
            <div className="table-container">
              <table className="data-table logs-table">
                <thead>
                  <tr>
                    <th>Action</th>
                    <th>Administrator</th>
                    <th>Record</th>
                    <th>Details</th>
                    <th>Date and Time</th>
                  </tr>
                </thead>

                <tbody>
                  {visibleLogs.map((log) => (
                    <tr key={log.id || `${log.action}-${log.created_at}`}>
                      <td>
                        <strong>{log.action || "Unknown action"}</strong>
                      </td>
                      <td>{log.admin_email || "Unknown administrator"}</td>
                      <td>
                        <span className="logs-entity-type">
                          {log.entity_type || "Legacy"}
                        </span>
                        <div className="logs-entity-id">
                          {log.entity_id || log.item_code || "—"}
                        </div>
                      </td>
                      <td>{getDetails(log)}</td>
                      <td>
                        <span className="logs-date">
                          <FiClock />
                          {formatLogDate(log.created_at)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {!loading && filteredLogs.length > 0 && (
            <div className="pagination">
              <span>
                Showing {(currentPage - 1) * PAGE_SIZE + 1}–
                {Math.min(currentPage * PAGE_SIZE, filteredLogs.length)} of{" "}
                {filteredLogs.length}
              </span>

              <div className="page-numbers">
                <button
                  disabled={currentPage === 1}
                  onClick={() => setPage((value) => value - 1)}
                >
                  Previous
                </button>

                <span>
                  {currentPage} / {totalPages}
                </span>

                <button
                  disabled={currentPage === totalPages}
                  onClick={() => setPage((value) => value + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </AdminShell>
  );
}

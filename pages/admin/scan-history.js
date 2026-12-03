import dynamic from "next/dynamic";

const ScanMap = dynamic(
  () => import("../../components/ScanMap"),
  { ssr: false }
);

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/router";
import {
  FiArrowLeft,
  FiMapPin,
  FiSearch,
  FiClock,
  FiPackage,
  FiRefreshCw,
  FiExternalLink
} from "react-icons/fi";

import supabase from "../../lib/supabase";
import AdminShell from "../../components/AdminShell";

const PAGE_SIZE = 10;

function formatDate(date) {
  if (!date) return "Unknown";

  return new Date(date).toLocaleString([], {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });
}

function statusLabel(status) {
  const labels = {
    shared: "Location shared",
    denied: "Permission denied",
    timeout: "Location timeout",
    unavailable: "Unavailable",
    not_shared: "Not shared"
  };

  return labels[status] || status || "Unknown";
}

export default function ScanHistory() {
  const router = useRouter();

  const [scans, setScans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const [page, setPage] = useState(1);

  async function loadScans() {
    setLoading(true);
    setErrorMessage("");

    try {
      const {
        data: { user },
        error: authError
      } = await supabase.auth.getUser();

      if (authError || !user) {
        router.push("/login");
        return;
      }

      const { data, error } = await supabase
        .from("NFC_Scans")
        .select(
          "id, item_code, item_name, scanned_at, user_agent, latitude, longitude, accuracy_meters, location_status"
        )
        .order("scanned_at", { ascending: false });

      if (error) throw error;

      setScans(data || []);
    } catch (error) {
      console.error("Scan history loading error:", error);

      setErrorMessage(
        "Unable to load scan history. Please check your database permissions and try again."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadScans();
  }, []);

  const sharedCount = scans.filter(
    (scan) => scan.location_status === "shared"
  ).length;

  const notSharedCount = scans.filter(
    (scan) => scan.location_status !== "shared"
  ).length;

  const filteredScans = useMemo(() => {
    return scans.filter((scan) => {
      const matchesSearch = [
        scan.item_name,
        scan.item_code,
        scan.location_status
      ].some((value) =>
        String(value || "")
          .toLowerCase()
          .includes(search.toLowerCase())
      );

      const matchesFilter =
        filter === "All" ||
        (filter === "Shared" && scan.location_status === "shared") ||
        (filter === "Not shared" && scan.location_status !== "shared");

      return matchesSearch && matchesFilter;
    });
  }, [scans, search, filter]);

  const pages = Math.max(
    1,
    Math.ceil(filteredScans.length / PAGE_SIZE)
  );

  const visibleScans = filteredScans.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE
  );

  function openMap(scan) {
    if (scan.latitude == null || scan.longitude == null) return;

    const url = `https://www.google.com/maps?q=${scan.latitude},${scan.longitude}`;

    window.open(url, "_blank", "noopener,noreferrer");
  }

  function hasCoordinates(scan) {
    return (
      scan.latitude !== null &&
      scan.latitude !== undefined &&
      scan.longitude !== null &&
      scan.longitude !== undefined
    );
  }

  return (
    <AdminShell>
      <div className="page-content">

        {/* HEADER */}
        <div className="page-heading">
          <div>
            <div className="eyebrow">NFC activity monitoring</div>

            <h1 className="page-title">GPS Scan History</h1>

            <p className="page-subtitle">
              Review NFC scans and voluntarily shared visitor locations.
            </p>
          </div>

          <div
            style={{
              display: "flex",
              gap: 10,
              flexWrap: "wrap"
            }}
          >
            <button
              className="button"
              onClick={() => router.push("/admin/dashboard")}
            >
              <FiArrowLeft /> Dashboard
            </button>

            <button
              className="button button-primary"
              onClick={loadScans}
              disabled={loading}
            >
              <FiRefreshCw /> Refresh
            </button>
          </div>
        </div>

        {/* STATISTICS */}
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-top">
              <span>Total scans</span>
              <span className="stat-icon">
                <FiPackage />
              </span>
            </div>

            <div className="stat-value">{scans.length}</div>
            <div className="stat-note">Recorded NFC scans</div>
          </div>

          <div className="stat-card">
            <div className="stat-top">
              <span>Locations shared</span>
              <span className="stat-icon">
                <FiMapPin />
              </span>
            </div>

            <div className="stat-value">{sharedCount}</div>
            <div className="stat-note">
              Scans with saved coordinates
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-top">
              <span>Not shared</span>
              <span className="stat-icon">
                <FiClock />
              </span>
            </div>

            <div className="stat-value">{notSharedCount}</div>
            <div className="stat-note">
              Other location statuses
            </div>
          </div>
        </div>
            <ScanMap scans={scans} />
        {/* SCAN TABLE */}
        <section className="panel">

          <div className="panel-head">
            <div>
              <h2 className="panel-title">NFC scan records</h2>

              <p className="panel-description">
                View scan dates, item details, and available locations.
              </p>
            </div>

            <div className="toolbar">
              <div className="search-box">
                <FiSearch className="search-symbol" />

                <input
                  placeholder="Search item name or code"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                />
              </div>
            </div>
          </div>

          {/* FILTERS */}
          <div
            style={{
              display: "flex",
              gap: 8,
              padding: "0 20px 18px",
              flexWrap: "wrap"
            }}
          >
            {["All", "Shared", "Not shared"].map((option) => (
              <button
                key={option}
                className={
                  filter === option
                    ? "button button-primary button-small"
                    : "button button-small"
                }
                onClick={() => {
                  setFilter(option);
                  setPage(1);
                }}
              >
                {option}
              </button>
            ))}
          </div>

          <div className="panel-table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Scan date</th>
                  <th>Location status</th>
                  <th>Coordinates</th>
                  <th>Accuracy</th>
                  <th>Map</th>
                </tr>
              </thead>

              <tbody>
                {visibleScans.map((scan) => {
                  const coordinatesAvailable = hasCoordinates(scan);

                  return (
                    <tr key={scan.id}>
                      <td>
                        <span className="item-name">
                          {scan.item_name || "Unnamed item"}
                        </span>

                        <span className="cell-sub mono">
                          {scan.item_code}
                        </span>
                      </td>

                      <td>
                        <span>{formatDate(scan.scanned_at)}</span>
                      </td>

                      <td>
                        <span
                          className={
                            scan.location_status === "shared"
                              ? "status-pill status-found"
                              : "status-pill status-lost"
                          }
                        >
                          {statusLabel(scan.location_status)}
                        </span>
                      </td>

                      <td className="mono">
                        {coordinatesAvailable ? (
                          <div style={{ fontSize: 12 }}>
                            <div>
                              {Number(scan.latitude).toFixed(6)}
                            </div>

                            <div>
                              {Number(scan.longitude).toFixed(6)}
                            </div>
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>

                      <td>
                        {scan.accuracy_meters != null
                          ? `±${Number(scan.accuracy_meters).toFixed(1)} m`
                          : "—"}
                      </td>

                      <td>
                        <button
                          className="button button-small"
                          disabled={!coordinatesAvailable}
                          onClick={() => openMap(scan)}
                          title="Open location in Google Maps"
                        >
                          <FiExternalLink />
                          View map
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {!loading && visibleScans.length === 0 && (
              <div className="table-empty">
                {errorMessage ||
                  "No scan records found. NFC scans will appear here."}
              </div>
            )}

            {loading && (
              <div className="table-empty">
                Loading NFC scan history...
              </div>
            )}
          </div>

          {/* PAGINATION */}
          {filteredScans.length > 0 && (
            <div className="pagination">
              <span>
                Showing{" "}
                {Math.min(
                  filteredScans.length,
                  (page - 1) * PAGE_SIZE + 1
                )}
                –
                {Math.min(
                  page * PAGE_SIZE,
                  filteredScans.length
                )}{" "}
                of {filteredScans.length} scans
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

        {/* PRIVACY NOTE */}
        <p
          style={{
            fontSize: 12,
            color: "#84918a",
            marginTop: 18,
            lineHeight: 1.7
          }}
        >
          <FiMapPin style={{ verticalAlign: "middle" }} /> Locations
          are displayed only when visitors voluntarily share their
          coordinates. A scan can still be recorded without location
          sharing.
        </p>

      </div>
    </AdminShell>
  );
}

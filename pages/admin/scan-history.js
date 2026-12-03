
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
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

const ScanMap = dynamic(
  () => import("../../components/ScanMap"),
  { ssr: false }
);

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

function hasCoordinates(scan) {
  return (
    scan.latitude !== null &&
    scan.latitude !== undefined &&
    scan.longitude !== null &&
    scan.longitude !== undefined &&
    Number.isFinite(Number(scan.latitude)) &&
    Number.isFinite(Number(scan.longitude))
  );
}

function openMap(scan) {
  if (!hasCoordinates(scan)) return;

  const url = `https://www.google.com/maps?q=${scan.latitude},${scan.longitude}`;

  window.open(url, "_blank", "noopener,noreferrer");
}

export default function ScanHistory() {
  const router = useRouter();

  const [scans, setScans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const [page, setPage] = useState(1);

  // LOAD SCAN HISTORY
  const loadScans = useCallback(async () => {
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
  }, [router]);

  useEffect(() => {
    loadScans();
  }, [loadScans]);

  // STATISTICS
  const sharedCount = scans.filter(
    (scan) => scan.location_status === "shared" && hasCoordinates(scan)
  ).length;

  const notSharedCount = scans.length - sharedCount;

  // SEARCH AND FILTER
  const filteredScans = useMemo(() => {
    return scans.filter((scan) => {
      const searchValue = search.toLowerCase();

      const matchesSearch = [
        scan.item_name,
        scan.item_code,
        scan.location_status
      ].some((value) =>
        String(value || "").toLowerCase().includes(searchValue)
      );

      const matchesFilter =
        filter === "All" ||
        (filter === "Shared" &&
          scan.location_status === "shared" &&
          hasCoordinates(scan)) ||
        (filter === "Not shared" &&
          !(scan.location_status === "shared" && hasCoordinates(scan)));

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

  // Keep page number valid when filters change
  useEffect(() => {
    if (page > pages) {
      setPage(pages);
    }
  }, [page, pages]);

  return (
    <AdminShell>
      <div className="page-content scan-history-page">

        {/* HEADER */}
        <div className="page-heading scan-history-heading">
          <div>
            <div className="eyebrow">
              NFC activity monitoring
            </div>

            <h1 className="page-title">
              GPS Scan History
            </h1>

            <p className="page-subtitle">
              Review NFC scans and voluntarily shared visitor locations.
            </p>
          </div>

          <div className="scan-history-actions">
            <button
              className="button"
              onClick={() => router.push("/admin/dashboard")}
            >
              <FiArrowLeft />
              Dashboard
            </button>

            <button
              className="button button-primary"
              onClick={loadScans}
              disabled={loading}
            >
              <FiRefreshCw />
              {loading ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        </div>

        {/* STATISTICS */}
        <div className="stats-grid scan-history-stats">

          <div className="stat-card">
            <div className="stat-top">
              <span>Total scans</span>
              <span className="stat-icon">
                <FiPackage />
              </span>
            </div>

            <div className="stat-value">
              {scans.length}
            </div>

            <div className="stat-note">
              Recorded NFC scans
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-top">
              <span>Locations shared</span>
              <span className="stat-icon">
                <FiMapPin />
              </span>
            </div>

            <div className="stat-value">
              {sharedCount}
            </div>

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

            <div className="stat-value">
              {notSharedCount}
            </div>

            <div className="stat-note">
              Scans without usable shared coordinates
            </div>
          </div>

        </div>

        {/* GPS MAP */}
        <ScanMap scans={scans} />

        {/* SCAN HISTORY PANEL */}
        <section className="panel scan-history-panel">

          <div className="panel-head scan-history-panel-head">
            <div>
              <h2 className="panel-title">
                NFC scan records
              </h2>

              <p className="panel-description">
                View scan dates, item details, and available locations.
              </p>
            </div>

            <div className="toolbar scan-history-toolbar">
              <div className="search-box scan-history-search">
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
          <div className="scan-history-filters">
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

          {/* ERROR MESSAGE */}
          {errorMessage && (
            <div className="scan-history-error">
              {errorMessage}
            </div>
          )}

          {/* DESKTOP TABLE */}
          <div className="scan-history-desktop">
            <div className="scan-table-responsive">
              <table className="scan-history-table">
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
                          {formatDate(scan.scanned_at)}
                        </td>

                        <td>
                          <span
                            className={
                              scan.location_status === "shared" &&
                              coordinatesAvailable
                                ? "status-pill status-found"
                                : "status-pill status-lost"
                            }
                          >
                            {statusLabel(scan.location_status)}
                          </span>
                        </td>

                        <td className="mono scan-coordinates">
                          {coordinatesAvailable ? (
                            <>
                              <div>
                                {Number(scan.latitude).toFixed(6)}
                              </div>

                              <div>
                                {Number(scan.longitude).toFixed(6)}
                              </div>
                            </>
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
            </div>
          </div>

          {/* MOBILE CARD LAYOUT */}
          <div className="scan-history-mobile">

            {visibleScans.map((scan) => {
              const coordinatesAvailable = hasCoordinates(scan);

              return (
                <article
                  className="scan-mobile-card"
                  key={scan.id}
                >
                  <div className="scan-mobile-card-top">
                    <div className="scan-mobile-item">
                      <span className="scan-mobile-item-icon">
                        <FiPackage />
                      </span>

                      <div>
                        <h3>
                          {scan.item_name || "Unnamed item"}
                        </h3>

                        <span className="cell-sub mono">
                          {scan.item_code}
                        </span>
                      </div>
                    </div>

                    <span
                      className={
                        scan.location_status === "shared" &&
                        coordinatesAvailable
                          ? "status-pill status-found"
                          : "status-pill status-lost"
                      }
                    >
                      {statusLabel(scan.location_status)}
                    </span>
                  </div>

                  <div className="scan-mobile-details">

                    <div className="scan-mobile-detail">
                      <span className="scan-mobile-label">
                        <FiClock /> Scan date
                      </span>

                      <strong>
                        {formatDate(scan.scanned_at)}
                      </strong>
                    </div>

                    <div className="scan-mobile-detail">
                      <span className="scan-mobile-label">
                        <FiMapPin /> Coordinates
                      </span>

                      <strong className="mono">
                        {coordinatesAvailable
                          ? `${Number(scan.latitude).toFixed(5)}, ${Number(scan.longitude).toFixed(5)}`
                          : "Not available"}
                      </strong>
                    </div>

                    <div className="scan-mobile-detail">
                      <span className="scan-mobile-label">
                        Location accuracy
                      </span>

                      <strong>
                        {scan.accuracy_meters != null
                          ? `±${Number(scan.accuracy_meters).toFixed(1)} meters`
                          : "Not available"}
                      </strong>
                    </div>

                  </div>

                  <button
                    className="button button-small scan-mobile-map-button"
                    disabled={!coordinatesAvailable}
                    onClick={() => openMap(scan)}
                  >
                    <FiExternalLink />
                    View location in Google Maps
                  </button>
                </article>
              );
            })}

          </div>

          {/* LOADING */}
          {loading && (
            <div className="table-empty">
              Loading NFC scan history...
            </div>
          )}

          {/* EMPTY STATE */}
          {!loading && visibleScans.length === 0 && (
            <div className="table-empty">
              {errorMessage
                ? "Please try refreshing the page."
                : "No scan records found. NFC scans will appear here."}
            </div>
          )}

          {/* PAGINATION */}
          {filteredScans.length > 0 && (
            <div className="pagination scan-history-pagination">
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
                  onClick={() => setPage((current) => current - 1)}
                >
                  Previous
                </button>

                <button className="current" disabled>
                  {page} / {pages}
                </button>

                <button
                  disabled={page === pages}
                  onClick={() => setPage((current) => current + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          )}

        </section>

        {/* PRIVACY NOTE */}
        <p className="scan-history-privacy">
          <FiMapPin />
          Locations are displayed only when visitors voluntarily share
          their coordinates. A scan can still be recorded without
          location sharing.
        </p>

      </div>
    </AdminShell>
  );
}

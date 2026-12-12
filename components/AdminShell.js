
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import {
  FiGrid,
  FiPackage,
  FiUsers,
  FiLogOut,
  FiSun,
  FiMoon,
  FiActivity,
  FiMenu,
  FiX,
  FiTrash2,
} from "react-icons/fi";

import supabase from "../lib/supabase";
import ConfirmModal from "./ConfirmModal";
import { logAdminAction } from "../lib/auditLog";

function getProfile(user) {
  const metadata = user?.user_metadata || {};

  const emailName = user?.email
    ?.split("@")[0]
    ?.replace(/[._-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

  const name =
    metadata.full_name ||
    metadata.name ||
    metadata.display_name ||
    [metadata.first_name, metadata.last_name].filter(Boolean).join(" ") ||
    emailName ||
    "Administrator";

  const rawAvatar =
    metadata.avatar_url ||
    metadata.picture ||
    metadata.profile_image ||
    metadata.avatar;

  let avatarUrl = "";

  try {
    if (rawAvatar && new URL(rawAvatar).protocol === "https:") {
      avatarUrl = rawAvatar;
    }
  } catch {}

  return {
    name: String(name).includes("@")
      ? emailName || "Administrator"
      : String(name),
    avatarUrl,
  };
}

export default function AdminShell({ children }) {
  const router = useRouter();
  const current = router.pathname;

  const [profile, setProfile] = useState({
    name: "Administrator",
    avatarUrl: "",
  });

  const [avatarFailed, setAvatarFailed] = useState(false);
  const [theme, setTheme] = useState("dark");
  const [authReady, setAuthReady] = useState(false);

  const [logoutOpen, setLogoutOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  // Responsive navigation state
  const [menuOpen, setMenuOpen] = useState(false);

  // Restore saved theme
  useEffect(() => {
    const savedTheme =
      window.localStorage.getItem("taptrack-theme") === "light"
        ? "light"
        : "dark";

    setTheme(savedTheme);
    document.documentElement.dataset.theme = savedTheme;
  }, []);

  function toggleTheme() {
    const nextTheme = theme === "dark" ? "light" : "dark";

    setTheme(nextTheme);
    document.documentElement.dataset.theme = nextTheme;
    window.localStorage.setItem("taptrack-theme", nextTheme);
  }

  // Close navigation after changing pages
  useEffect(() => {
    setMenuOpen(false);
  }, [router.asPath]);

  // Close navigation with Escape and prevent background scrolling
  useEffect(() => {
    if (!menuOpen) return;

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
    };
  }, [menuOpen]);

  // Verify administrator session
  useEffect(() => {
    let active = true;

    const verifyUser = async () => {
      const {
        data: { user },
        error,
      } = await supabase.auth.getUser();

      if (!active) return;

      if (error || !user) {
        router.replace("/login");
        return;
      }

      setProfile(getProfile(user));
      setAvatarFailed(false);
      setAuthReady(true);
    };

    verifyUser();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;

      if (event === "SIGNED_OUT" || !session?.user) {
        setAuthReady(false);
        router.replace("/login");
        return;
      }

      setProfile(getProfile(session.user));
      setAvatarFailed(false);
      setAuthReady(true);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [router]);

  // Logout with activity logging
  async function performLogout(reason = "manual") {
    if (loggingOut) return;

    setLoggingOut(true);

    try {
      const { error: logError } = await logAdminAction({
        action: "Logged Out",
        entityType: "admin",
        entityId: "session",
        details: {
          reason,
          logged_out_at: new Date().toISOString(),
        },
      });

      if (logError) {
        console.error("Logout audit log failed:", logError);
      }

      const { error } = await supabase.auth.signOut();

      if (error) {
        console.error("Could not sign out:", error);
        alert("Unable to sign out. Please try again.");
        setLoggingOut(false);
        return;
      }

      router.replace("/login");
    } catch (error) {
      console.error("Logout error:", error);
      alert("Something went wrong while signing out.");
      setLoggingOut(false);
    }
  }

  // Automatic logout after 15 minutes of inactivity
  useEffect(() => {
    if (!authReady) return undefined;

    let timeout;

    const reset = () => {
      clearTimeout(timeout);

      timeout = setTimeout(() => {
        performLogout("inactivity_timeout");
      }, 15 * 60 * 1000);
    };

    ["mousemove", "keydown", "click", "touchstart"].forEach((event) => {
      window.addEventListener(event, reset);
    });

    reset();

    return () => {
      clearTimeout(timeout);

      ["mousemove", "keydown", "click", "touchstart"].forEach((event) => {
        window.removeEventListener(event, reset);
      });
    };
  }, [authReady]);

  const links = [
    ["/admin/dashboard", "Overview", <FiGrid key="grid" />],
    ["/admin/add-item", "Add item", <FiPackage key="package" />],
    ["/admin/owners", "Owners", <FiUsers key="users" />],
    ["/admin/trash", "Trash", <FiTrash2 key="trash" />],
    ["/admin/logs", "Activity Logs", <FiActivity key="activity" />],
  ];

  const initials = profile.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

  if (!authReady) {
    return (
      <div className="route-loading" role="status" aria-live="polite">
        <span className="loading-spinner" />
        <span>Checking your session…</span>
      </div>
    );
  }

  return (
    <div className={`app-shell ${menuOpen ? "mobile-menu-open" : ""}`}>

      {/* Mobile backdrop */}
      {menuOpen && (
        <button
          type="button"
          className="sidebar-backdrop"
          aria-label="Close navigation menu"
          onClick={() => setMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        id="admin-sidebar"
        className={`sidebar ${menuOpen ? "mobile-open" : ""}`}
        aria-label="Administrator navigation"
      >
        <Link
          href="/admin/dashboard"
          className="brand"
          onClick={() => setMenuOpen(false)}
        >
          <span className="brand-mark brand-icon">
            <img src="/taptrack-icon.svg" alt="" />
          </span>

          <span>
            <span className="brand-name">NFC TapTrack</span>
            <span className="brand-caption" style={{ display: "block" }}>
              Campus lost &amp; found
            </span>
          </span>
        </Link>

        {/* Mobile close button */}
        <button
          type="button"
          className="mobile-sidebar-close"
          onClick={() => setMenuOpen(false)}
          aria-label="Close navigation"
        >
          <FiX />
        </button>

        <div className="nav-label">WORKSPACE</div>

        <nav>
          {links.map(([href, label, icon]) => (
            <Link
              key={href}
              href={href}
              onClick={() => setMenuOpen(false)}
              className={`nav-link ${
                current === href ||
                (href === "/admin/dashboard" && current.includes("/edit"))
                  ? "active"
                  : ""
              }`}
            >
              <span className="nav-icon">{icon}</span>
              {label}
            </Link>
          ))}
        </nav>

        <div className="sidebar-bottom">

          {/* Theme toggle */}
          <button
            type="button"
            className="theme-toggle"
            role="switch"
            aria-checked={theme === "dark"}
            onClick={toggleTheme}
          >
            <span className="theme-toggle-icon">
              {theme === "dark" ? <FiSun /> : <FiMoon />}
            </span>

            <span className="theme-toggle-label">
              {theme === "dark" ? "Light mode" : "Dark mode"}
            </span>

            <span className={`theme-switch ${theme === "dark" ? "is-dark" : ""}`}>
              <span />
            </span>
          </button>
          
          {/* Administrator profile and sign out */}
          <div className="profile-row">
            <div className="avatar profile-avatar">
              {profile.avatarUrl && !avatarFailed ? (
                <img
                  src={profile.avatarUrl}
                  alt={`${profile.name} profile`}
                  onError={() => setAvatarFailed(true)}
                />
              ) : (
                initials
              )}
            </div>

            <div className="profile-copy">
              <div className="profile-name" title={profile.name}>
                {profile.name}
              </div>
              <div className="profile-role">Administrator</div>
            </div>

            <button
              type="button"
              className="sidebar-signout-button"
              onClick={() => setLogoutOpen(true)}
              title="Sign out"
              aria-label="Sign out"
            >
              <FiLogOut />
            </button>
          </div>
        </div>
      </aside>

      {/* Main panel */}
      <main className="main-panel">

        <header className="topbar">

          <div className="topbar-left">

            {/* Hamburger menu */}
            <button
              type="button"
              className="mobile-menu-toggle"
              onClick={() => setMenuOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={menuOpen}
              aria-controls="admin-sidebar"
            >
              <FiMenu />
            </button>

            <div className="crumb">
              Workspace
              <span style={{ padding: "0 7px", color: "#c3ccc6" }}>
                /
              </span>
              {current.includes("owners")
                ? "Owners"
                : current.includes("add-item")
                ? "Add item"
                : current.includes("trash")
                ? "Trash"
                : current.includes("logs")
                ? "Activity Logs"
                : current.includes("edit")
                ? "Edit item"
                : "Overview"}
            </div>

          </div>

          <div className="top-actions">
            <span className="top-date">NFC item management</span>
          </div>

        </header>

        {children}

      </main>

      {/* Logout confirmation */}
      <ConfirmModal
        open={logoutOpen}
        title="Sign out of TapTrack?"
        message="Are you sure you want to end your administrator session?"
        confirmText="Yes, sign out"
        cancelText="Stay logged in"
        danger={false}
        busy={loggingOut}
        onCancel={() => setLogoutOpen(false)}
        onConfirm={() => performLogout("manual")}
      />

    </div>
  );
}

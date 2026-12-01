
import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { FiCheckCircle, FiPackage } from "react-icons/fi";
import supabase from "../../lib/supabase";

export default function ItemPage() {
  const router = useRouter();
  const { code } = router.query;

  const [item, setItem] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!router.isReady || !code) return;

    let cancelled = false;

    async function loadItem() {
      setLoading(true);

      const { data, error } = await supabase
        .from("Items_Table")
        .select("*")
        .eq("item_code", code)
        .maybeSingle();

      if (cancelled) return;

      if (error) {
        console.error("Item loading error:", error);
        setItem(null);
        setLoading(false);
        return;
      }

      setItem(data);
      setLoading(false);

      // Record the scan only when a valid item is found
      if (data) {
        try {
          const response = await fetch("/api/nfc-scan", {
            method: "POST",
            headers: {
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              item_code: data.item_code
            })
          });

          if (!response.ok) {
            console.error("Could not record NFC scan.");
          }
        } catch (error) {
          console.error("NFC scan request failed:", error);
        }
      }
    }

    loadItem();

    return () => {
      cancelled = true;
    };
  }, [router.isReady, code]);

  if (loading) {
    return <main className="loading-page">Loading item details…</main>;
  }

  return (
    <main className="public-screen">
      <article className="public-card">
        <header className="public-top">
          <div className="brand">
            <span className="brand-mark brand-icon">
              <img src="/taptrack-icon.svg" alt="" />
            </span>

            <span>
              <span className="brand-name">TapTrack</span>
              <span
                className="brand-caption"
                style={{ display: "block" }}
              >
                Campus lost &amp; found
              </span>
            </span>
          </div>
        </header>

        {item ? (
          <>
            <section className="public-body">
              <p className="public-kicker">
                NFC item identification
              </p>

              <h1>{item.item_name || "Registered item"}</h1>

              <p className="public-copy">
                This item is registered with NFC TapTrack. If you found it,
                please hand it to the campus lost and found desk so it can
                be returned to its owner.
              </p>

              <div className="public-status">
                <span>Current item status</span>

                <strong
                  className={`status-pill status-${String(
                    item.status || ""
                  ).toLowerCase()}`}
                >
                  {item.status || "Unknown"}
                </strong>
              </div>

              <p
                style={{
                  fontSize: 10,
                  color: "#87938b",
                  margin: "15px 0 0"
                }}
              >
                Item reference · {item.item_code}
              </p>
            </section>

            <footer className="public-footer">
              <FiCheckCircle
                style={{
                  verticalAlign: "middle",
                  marginRight: 5,
                  color: "#18734c"
                }}
              />
              Thank you for helping return this belonging.
            </footer>
          </>
        ) : (
          <section className="public-body">
            <div
              className="stat-icon"
              style={{
                width: 40,
                height: 40,
                marginBottom: 17
              }}
            >
              <FiPackage />
            </div>

            <h1>Item not found</h1>

            <p className="public-copy">
              This NFC link does not match a registered item. Please check
              the tag or contact the campus lost and found desk.
            </p>
          </section>
        )}
      </article>

      <p style={{ fontSize: 10, color: "#859189", marginTop: 17 }}>
        © {new Date().getFullYear()} NFC TapTrack
      </p>
    </main>
  );
}

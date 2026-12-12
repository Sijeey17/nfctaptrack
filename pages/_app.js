
import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import Head from "next/head";
import "../app/globals.css";

export default function App({ Component, pageProps }) {
  const router = useRouter();
  const [isNavigating, setIsNavigating] = useState(false);

  useEffect(() => {
    const start = () => setIsNavigating(true);
    const finish = () => setIsNavigating(false);

    router.events.on("routeChangeStart", start);
    router.events.on("routeChangeComplete", finish);
    router.events.on("routeChangeError", finish);

    return () => {
      router.events.off("routeChangeStart", start);
      router.events.off("routeChangeComplete", finish);
      router.events.off("routeChangeError", finish);
    };
  }, [router]);

  return (
    <>
      <Head>
        <title>NFC TapTrack | Lost &amp; Found</title>
        <meta
          name="description"
          content="Keep campus belongings connected to their owners with NFC TapTrack."
        />
        <link
          rel="icon"
          type="image/svg+xml"
          href="/taptrack-icon.svg"
        />
        <link
          rel="shortcut icon"
          href="/taptrack-icon.svg"
        />
      </Head>

      <Component {...pageProps} />

      {isNavigating && (
        <div
          className="route-loading"
          role="status"
          aria-live="polite"
        >
          <span className="loading-spinner" />
          <span>Loading page…</span>
        </div>
      )}
    </>
  );
}

import Script from "next/script";
import { GA_ID } from "@/lib/analytics";

// GA4 tag for every page. App Router navigations (pushState) are counted as
// page_view by GA4 Enhanced Measurement ("Page changes based on browser
// history events", on by default), so no manual page_view is sent here.
export default function Analytics() {
  if (!GA_ID) return null;
  return (
    <>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} strategy="afterInteractive" />
      <Script id="ga4-init" strategy="afterInteractive">
        {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;gtag('js',new Date());gtag('config','${GA_ID}');`}
      </Script>
    </>
  );
}

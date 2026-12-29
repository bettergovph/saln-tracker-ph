import { useEffect } from "react";
import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useLocation,
} from "react-router";
import { PostHogProvider, usePostHog } from 'posthog-js/react'
import { dropInjectedBridgeErrors } from "./analytics";

import type { Route } from "./+types/root";
import stylesheet from "./app.css?url";
import { Header } from "./components/layout/Header";
import { Footer } from "./components/layout/Footer";
import { EmptyState } from "./components/ui/Archive";
import { PageMasthead } from "./components/layout/PageMasthead";
import { NavigationStatus } from "./components/Loading";

export const links: Route.LinksFunction = () => [
  { rel: "stylesheet", href: stylesheet },
  { rel: "icon", type: "image/png", href: "/favicon-96x96.png", sizes: "96x96" },
  { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
  { rel: "shortcut icon", href: "/favicon.ico" },
  { rel: "apple-touch-icon", sizes: "180x180", href: "/apple-touch-icon.png" },
  { rel: "manifest", href: "/site.webmanifest" },
];

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="apple-mobile-web-app-title" content="SALN Tracker PH" />
        <meta name="google-site-verification" content="8eVz-3g4SCi3zM_wW6c7Hr8LsobQZ5BxPMac-hKpGSU" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <NavigationStatus />
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

// Kept outside the component, because an error page unmounts App.
let lastPathname: string | undefined;

/** PostHog counts the first page itself. This counts the pages opened from it, once React has set their title; PostHog's own 'history_change' runs earlier and records the previous page's title. */
function PageViews() {
  const { pathname } = useLocation();
  const posthog = usePostHog();
  useEffect(() => {
    if (lastPathname && lastPathname !== pathname) posthog.capture("$pageview");
    lastPathname = pathname;
  }, [pathname, posthog]);
  return null;
}

export default function App() {
  const apiKey = import.meta.env.VITE_PUBLIC_POSTHOG_KEY;
  if (!apiKey) return <Outlet />;
  return (
    <PostHogProvider
      apiKey={apiKey}
      options={{
        api_host: import.meta.env.VITE_PUBLIC_POSTHOG_HOST,
        capture_pageview: true,
        capture_pageleave: true,
        capture_exceptions: true,
        before_send: dropInjectedBridgeErrors,
        autocapture: false,
        disable_session_recording: true,
        debug: import.meta.env.MODE === "development",
      }}
    >
      <PageViews />
      <Outlet />
    </PostHogProvider>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let message = "The page could not load";
  let details = "An unexpected error occurred.";
  let stack: string | undefined;

  if (isRouteErrorResponse(error)) {
    message = error.status === 404 ? "Page not found" : "The page could not load";
    details =
      error.status === 404
        ? "The requested page could not be found."
        : error.statusText || details;
  } else if (import.meta.env.DEV && error && error instanceof Error) {
    details = error.message;
    stack = error.stack;
  }

  return (
    <>
      <Header />
      <main id="main-content" tabIndex={-1}>
        <PageMasthead title={message} />
        <div className="archive-container py-8 md:py-10">
          <EmptyState title="Try another page" action={<a href="/">Return Home</a>}>
            <p>{details}</p>
          </EmptyState>
          {stack && (
            <pre className="w-full p-4 overflow-x-auto">
              <code>{stack}</code>
            </pre>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}

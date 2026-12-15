import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The dev-only route indicator defaults to bottom-left, which on a phone
  // viewport sits exactly on top of the Dashboard tab and swallows taps.
  // Top-left keeps it (it still reports build and route state) but away from
  // both the tab bar and the top-right toasts.
  devIndicators: { position: "top-left" },
};

export default nextConfig;

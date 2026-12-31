import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/dm-sans/index.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cabin studies | Imagegen",
  description: "Preview an illustration series in a private image workspace.",
};

// Set the palette before the browser paints the server-rendered page.
const initialTheme = `(() => {
  let mode;
  try { mode = localStorage.getItem("appearance"); } catch {}
  if (mode !== "light" && mode !== "dark") {
    document.documentElement.dataset.followDevice = "true";
    mode = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  document.documentElement.dataset.theme = mode;
})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: initialTheme }} />
      </head>
      <body>{children}</body>
    </html>
  );
}

import type { Metadata } from "next";
import { connection } from "next/server";
import { readTheme } from "../db/owner";
import type { ReactNode } from "react";
import "@fontsource-variable/dm-sans/index.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cabin studies | Unfinished",
  description:
    "Explore four alpine prints and try edits in Unfinished, a private image workspace.",
};

const deviceTheme = `document.documentElement.dataset.theme =
  matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";`;

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  await connection();
  const theme = await readTheme();
  const follow = theme === "system";
  return (
    <html
      lang="en"
      data-theme={theme}
      data-follow-device={follow ? "true" : undefined}
      suppressHydrationWarning
    >
      <head>
        {follow && <script dangerouslySetInnerHTML={{ __html: deviceTheme }} />}
      </head>
      <body>{children}</body>
    </html>
  );
}

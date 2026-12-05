import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AI Misinformation Detector (Multimodal)",
  description:
    "Paste a claim and its image to see whether the post reads as credible or misleading.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

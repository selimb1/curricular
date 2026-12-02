import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Curricumax | Honest ATS Score & Tech Job-Search Copilot",
    template: "%s | Curricumax",
  },
  description:
    "Upload your CV, get a deterministic 5-part ATS score with exact fixes, tailor honestly without fabricated metrics, and export ATS-safe PDF/DOCX.",
  openGraph: {
    title: "Curricumax — Honest ATS Score & Tech Job-Search Copilot",
    description:
      "Deterministic ATS scoring, zero-hallucination CV tailoring, Atlas daily role digest, and interview prep.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Curricumax — Tech Job-Search Copilot",
    description:
      "Fix your CV before the ATS filters you out. Built for engineers, designers, PMs, and ML practitioners.",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}

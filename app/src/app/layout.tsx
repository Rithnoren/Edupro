import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Schoolama - K12 School Management",
  description: "Multi-campus K12 school management for IB and Cambridge schools",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}

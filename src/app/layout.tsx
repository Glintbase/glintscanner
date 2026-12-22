import type { Metadata } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
});

const SITE_JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": "https://glintbase.dev/#org",
      "name": "Glintbase",
      "url": "https://glintbase.dev",
      "sameAs": ["https://github.com/Glintbase"]
    },
    {
      "@type": "WebApplication",
      "@id": "https://scan.glintbase.dev/#app",
      "name": "Glintbase Scanner",
      "url": "https://scan.glintbase.dev",
      "description": "Scores how ready a website, its docs, API or MCP server is for AI agents (Agent Readiness Score, ARS 3.4) and runs live races of real AI agents on a site.",
      "applicationCategory": "DeveloperApplication",
      "operatingSystem": "Any (web)",
      "isAccessibleForFree": true,
      "publisher": { "@id": "https://glintbase.dev/#org" }
    }
  ]
};

export const metadata: Metadata = {
  metadataBase: new URL("https://scan.glintbase.dev"),
  title: {
    default: "Glintbase Scanner — AI Agent Readiness Audit",
    template: "%s — Glintbase",
  },
  description:
    "Analyze whether AI agents like Cursor, Claude Code, and Copilot can reliably understand and use your product documentation. Infrastructure for AI-agent-ready repositories.",
  keywords: [
    "AI agent readiness",
    "documentation scanner",
    "MCP compatibility",
    "llms.txt",
    "developer documentation audit",
    "Cursor",
    "Claude Code",
    "Copilot",
    "AI infrastructure",
    "Glintbase",
    "agent-ready docs",
    "semantic structure",
    "API discoverability",
  ],
  authors: [{ name: "Glintbase", url: "https://glintbase.dev" }],
  creator: "Glintbase",
  publisher: "Glintbase",

  // 1. THIS IS THE VERIFICATION KEY MERGED PERFECTLY INSIDE YOUR METADATA OBJECT
  verification: {
    google: "k0DX8PtCSHYedje9IPPug8EIPeS_ETRAdRjtGIYm-3g",
  },

  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    siteName: "Glintbase Scanner",
    title: "Glintbase Scanner — AI Agent Readiness Audit",
    description:
      "Analyze whether AI agents like Cursor, Claude Code, and Copilot can reliably understand and use your product documentation.",
    url: "https://scan.glintbase.dev",
  },
  twitter: {
    card: "summary_large_image",
    title: "Glintbase Scanner — AI Agent Readiness Audit",
    description:
      "Analyze whether AI agents like Cursor, Claude Code, and Copilot can reliably understand and use your product documentation.",
    creator: "@glintbase",
    site: "@glintbase",
  },
  alternates: {
    canonical: "https://scan.glintbase.dev",
  },
  icons: {
    icon: "/favicon.ico",
    apple: "/icon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${plusJakartaSans.variable} ${jetbrainsMono.variable} h-full scroll-smooth`}>
      <head>
        <script
          type="application/ld+json"
          // Static, author-controlled JSON: what the site is and who publishes it.
          dangerouslySetInnerHTML={{ __html: JSON.stringify(SITE_JSON_LD) }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `
(function() {
  if (typeof window === 'undefined') return;
  window.modelContext = window.modelContext || {};
  if (!window.modelContext.tools) window.modelContext.tools = [];
  
  const tools = [
    {
      name: 'scan_domain',
      description: 'Audit a domain for AI agent readiness across Discovery, Access, Usability, and Payments.',
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'Domain URL to audit' }
        },
        required: ['url']
      }
    },
    {
      name: 'get_score',
      description: 'Fetch cached ARS readiness score and letter grade for a company slug.',
      parameters: {
        type: 'object',
        properties: {
          slug: { type: 'string', description: 'Company slug (e.g. stripe, supabase)' }
        },
        required: ['slug']
      }
    },
    {
      name: 'get_leaderboard',
      description: 'Query top ranked agent-ready domains across categories.',
      parameters: {
        type: 'object',
        properties: {
          limit: { type: 'number', description: 'Number of results (default 10)' }
        }
      }
    }
  ];

  window.modelContext.tools.push(...tools);
  if (typeof document !== 'undefined') {
    document.modelContext = window.modelContext;
  }
})();
            `,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col w-full min-w-0 bg-black text-[#F1F5F9] font-sans selection:bg-[#FF3300]/30 selection:text-white">
        {children}
      </body>
    </html>
  );
}


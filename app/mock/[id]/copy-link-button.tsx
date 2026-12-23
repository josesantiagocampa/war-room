"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

// A client component: it needs `onClick` and `window`, and neither exists on the server.
export default function CopyLinkButton() {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      // The clipboard API only works in the browser, and only on https or localhost.
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Permission denied or an unsupported browser: the address bar still has the link, so do nothing.
    }
  }

  return (
    <Button variant="outline" size="sm" onClick={copy}>
      {copied ? "Copied" : "Copy link"}
    </Button>
  );
}

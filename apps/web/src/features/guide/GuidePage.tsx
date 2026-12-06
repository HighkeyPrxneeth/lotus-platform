// The public guide page at /guide, which shows the explainer kept in guide.html.
import type { MouseEvent } from "react";
import { useNavigate } from "react-router";
import "./guide.css";
import guide from "./guide.html?raw";

/**
 * "How LOTUS works": a public explainer of the whole system, from the problem through every step,
 * the cryptography, the evaluation and its limits. The page is static markup kept in guide.html so
 * its diagrams stay plain SVG; links into the app go through the router instead of reloading.
 */
export default function GuidePage() {
  const navigate = useNavigate();

  // Only a plain left click on a link to an app path (starting with "/") is taken over. A click
  // with a modifier key, or on a link with a target, keeps the browser's usual behavior, such as
  // opening a new tab.
  const followAppLinks = (event: MouseEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = (event.target as Element).closest("a");
    const href = link?.getAttribute("href");
    if (!href?.startsWith("/") || link?.target) return;
    event.preventDefault();
    navigate(href);
  };

  return (
    // The markup is fixed content shipped with the app, not user input.
    <div
      className="lotus-guide"
      onClick={followAppLinks}
      dangerouslySetInnerHTML={{ __html: guide }}
    />
  );
}

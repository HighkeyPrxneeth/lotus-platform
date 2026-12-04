// A hook that tells console components which section the current page belongs to.
import { useLocation } from "react-router";
import { sectionById, type ConsoleSection } from "./sections";

/** The registered section for the current /console/<id> URL. */
export function useConsoleSection(): ConsoleSection | undefined {
  const { pathname } = useLocation();
  // "/console/lots/123".split("/") is ["", "console", "lots", "123"]: index 2 is the section id.
  return sectionById(pathname.split("/")[2]);
}

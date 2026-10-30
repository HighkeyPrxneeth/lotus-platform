import { useLocation } from "react-router";
import { sectionById, type ConsoleSection } from "./sections";

/** The registered section for the current /console/<id> URL. */
export function useConsoleSection(): ConsoleSection | undefined {
  const { pathname } = useLocation();
  return sectionById(pathname.split("/")[2]);
}

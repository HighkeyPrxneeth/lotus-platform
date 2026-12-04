// Tests for the console frame: which sections a role sees, the page for another role's section,
// and the redirect to sign-in.
import { screen, within } from "@testing-library/react";
import { Route, Routes } from "react-router";
import { describe, expect, it } from "vitest";
import { pharmacist, session, workspaceFor } from "@/test/fixtures";
import { renderWithApp, stubFetch } from "@/test/render";
import ConsoleShell from "./ConsoleShell";

function renderConsole(route: string) {
  return renderWithApp(
    <Routes>
      <Route path="/console" element={<ConsoleShell />}>
        <Route path=":section" element={<p>Section body</p>} />
      </Route>
      <Route path="/login" element={<p>Sign-in page</p>} />
    </Routes>,
    { route },
  );
}

describe("ConsoleShell", () => {
  it("shows only the signed-in role's sections and a Local ledger without a height", async () => {
    stubFetch({
      "GET /api/session": { body: session(pharmacist) },
      "GET /api/workspace": { body: workspaceFor(pharmacist) },
    });
    renderConsole("/console/overview");
    const nav = await screen.findByRole("navigation", { name: "Console" });
    expect(within(nav).getByRole("link", { name: /Counter/ })).toBeInTheDocument();
    expect(within(nav).queryByRole("link", { name: /Lots/ })).not.toBeInTheDocument();
    expect(within(nav).queryByRole("link", { name: /Recalls/ })).not.toBeInTheDocument();
    // /api/ledger/status is not stubbed (404), so the indicator falls back to the session's mode.
    expect(
      await screen.findByRole("button", { name: /^Local ledger\. Open activity/ }),
    ).toBeInTheDocument();
    expect(await screen.findByText("Northside Pharmacy")).toBeInTheDocument();
  });

  it("explains when a section belongs to another role", async () => {
    stubFetch({
      "GET /api/session": { body: session(pharmacist) },
      "GET /api/workspace": { body: workspaceFor(pharmacist) },
    });
    renderConsole("/console/recalls");
    expect(await screen.findByText(/isn’t part of the pharmacy workspace/)).toBeInTheDocument();
    expect(screen.queryByText("Section body")).not.toBeInTheDocument();
  });

  it("sends signed-out visitors to sign in", async () => {
    stubFetch({ "GET /api/session": { body: session(null) } });
    renderConsole("/console/overview");
    expect(await screen.findByText("Sign-in page")).toBeInTheDocument();
  });
});

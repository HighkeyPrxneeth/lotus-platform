// Tests for the public pages outside the patient app: staff sign-in, the guide, joining from an
// invitation, and the pack check. The API is replaced by stubbed fetch answers.
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { describe, expect, it } from "vitest";
import { pharmacist, session } from "@/test/fixtures";
import { renderWithApp, stubFetch } from "@/test/render";
import JoinPage from "./auth/JoinPage";
import LoginPage from "./auth/LoginPage";
import GuidePage from "./guide/GuidePage";
import VerifyPage from "./verify/VerifyPage";

describe("LoginPage", () => {
  it("validates inline, signs in and continues to the console", async () => {
    const calls = stubFetch({
      "GET /api/session": { body: session(null) },
      "POST /api/login": { body: { user: pharmacist, csrf: "csrf-token" } },
    });
    renderWithApp(
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/console/*" element={<p>Console</p>} />
      </Routes>,
      { route: "/login?next=/console/counter" },
    );
    await userEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    expect(screen.getByText("Enter your email.")).toBeInTheDocument();
    expect(calls.some((call) => call.path === "/api/login")).toBe(false);

    await userEvent.type(screen.getByLabelText("Email"), "pharmacist@northside.test");
    await userEvent.type(screen.getByLabelText("Password"), "a long enough password");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Console")).toBeInTheDocument();
    expect(calls.find((call) => call.path === "/api/login")?.body).toEqual({
      email: "pharmacist@northside.test",
      password: "a long enough password",
    });
  });

  it("shows the API's message when credentials are wrong", async () => {
    stubFetch({
      "GET /api/session": { body: session(null) },
      "POST /api/login": {
        status: 401,
        body: { error: { code: "INVALID_LOGIN", message: "Email or password is incorrect." } },
      },
    });
    renderWithApp(<LoginPage />, { route: "/login" });
    await userEvent.type(await screen.findByLabelText("Email"), "a@b.co");
    await userEvent.type(screen.getByLabelText("Password"), "wrong password");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Email or password is incorrect.")).toBeInTheDocument();
  });

  it("redirects to first-run setup when no operator exists", async () => {
    stubFetch({ "GET /api/session": { body: session(null, { setupRequired: true }) } });
    renderWithApp(
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/setup" element={<p>Setup</p>} />
      </Routes>,
      { route: "/login" },
    );
    expect(await screen.findByText("Setup")).toBeInTheDocument();
  });

  it("opens the guide from the help button beside the theme toggle", async () => {
    stubFetch({ "GET /api/session": { body: session(null) } });
    renderWithApp(
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/guide" element={<p>Guide</p>} />
      </Routes>,
      { route: "/login" },
    );
    await userEvent.click(await screen.findByRole("button", { name: "How LOTUS works" }));
    expect(await screen.findByText("Guide")).toBeInTheDocument();
  });
});

describe("GuidePage", () => {
  it("explains the system section by section", () => {
    renderWithApp(<GuidePage />, { route: "/guide" });
    for (const name of ["The problem", "Architecture", "Walkthrough", "What's new", "References"])
      expect(screen.getByRole("heading", { level: 2, name })).toBeInTheDocument();
    expect(screen.getAllByRole("img").length).toBeGreaterThan(30);
  });

  it("opens app links in place instead of reloading the page", async () => {
    renderWithApp(
      <Routes>
        <Route path="/guide" element={<GuidePage />} />
        <Route path="/login" element={<p>Sign-in screen</p>} />
      </Routes>,
      { route: "/guide" },
    );
    await userEvent.click(screen.getByRole("link", { name: "Staff sign in" }));
    expect(await screen.findByText("Sign-in screen")).toBeInTheDocument();
  });
});

describe("JoinPage", () => {
  it("reads the token from ?invite= links and shows the invited role", async () => {
    stubFetch({
      "GET /api/session": { body: session(null) },
      "GET /api/invitations/abc123": {
        body: { name: "Asha Rao", email: "asha@northside.test", role: "pharmacy" },
      },
    });
    renderWithApp(
      <Routes>
        <Route path="/join" element={<JoinPage />} />
      </Routes>,
      { route: "/join?invite=abc123" },
    );
    expect(await screen.findByText("Pharmacy")).toBeInTheDocument();
    expect(screen.getByDisplayValue("asha@northside.test")).toBeInTheDocument();
  });

  it("explains an expired invitation", async () => {
    stubFetch({
      "GET /api/invitations/expired-token": {
        status: 404,
        body: {
          error: { code: "INVITATION_EXPIRED", message: "Invitation is unavailable or expired." },
        },
      },
    });
    renderWithApp(
      <Routes>
        <Route path="/join/:token" element={<JoinPage />} />
      </Routes>,
      { route: "/join/expired-token" },
    );
    expect(await screen.findByText("Invitation is unavailable or expired.")).toBeInTheDocument();
  });
});

describe("VerifyPage", () => {
  const lot = {
    id: "0xabc",
    name: "Amoxicillin 500 mg",
    code: "0093-3109",
    namespace: "NDC",
    lotNumber: "A24117",
    expiry: Math.floor(Date.now() / 1000) + 86_400 * 365,
    registeredAt: Math.floor(Date.now() / 1000) - 86_400,
    manufacturer: "Acme Pharma",
  };

  it("checks a pack from its link and shows a recall with instructions", async () => {
    const calls = stubFetch({
      "GET /api/public/verify": {
        body: {
          matches: [{ ...lot, recallId: "r1" }],
          custody: [
            {
              lotId: "0xabc",
              status: "accepted",
              fromRole: "manufacturer",
              toRole: "distributor",
              day: 0,
            },
          ],
          recalls: [
            {
              id: "r1",
              lotId: "0xabc",
              classification: 2,
              reason: "Failed dissolution",
              instructions: "Return unused capsules to your pharmacy.",
              issuedAt: 1,
            },
          ],
          checkedAt: Date.now(),
        },
      },
    });
    renderWithApp(<VerifyPage />, { route: "/verify?code=0093-3109&lot=A24117&namespace=NDC" });
    expect(await screen.findByText("This lot has been recalled")).toBeInTheDocument();
    expect(screen.getByText("Return unused capsules to your pharmacy.")).toBeInTheDocument();
    expect(screen.getByText("Class II")).toBeInTheDocument();
    expect(calls[0]?.path).toBe("/api/public/verify?code=0093-3109&lot=A24117&namespace=NDC");
  });

  it("distinguishes a lot that is not in the registry", async () => {
    stubFetch({
      "GET /api/public/verify": {
        body: { matches: [], custody: [], recalls: [], checkedAt: Date.now() },
      },
    });
    renderWithApp(<VerifyPage />, { route: "/verify?code=1&lot=2" });
    expect(await screen.findByText("Not found in the registry")).toBeInTheDocument();
  });

  it("asks for both fields before checking", async () => {
    const calls = stubFetch({});
    renderWithApp(<VerifyPage />, { route: "/verify" });
    await userEvent.click(screen.getByRole("button", { name: "Check this lot" }));
    expect(screen.getByText("Enter the product code printed on the pack.")).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });
});

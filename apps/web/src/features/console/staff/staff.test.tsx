/**
 * Tests for staff access: creating an invitation (link and QR) for the organization's role, and
 * showing each person's status with revocation offered only for active staff.
 */
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { careWorkspace, staffUser } from "@/test/care-fixtures";
import { session } from "@/test/fixtures";
import { renderWithApp, stubFetch } from "@/test/render";
import StaffSection from ".";

const workspace = careWorkspace("operator", {
  organizations: [
    {
      id: "org-clinic",
      name: "Riverside Clinic",
      type: "prescriber",
      region: 2,
      facility: "Main",
      active: true,
    },
  ],
  actors: [
    { id: "member_a", orgId: "org-clinic", role: "prescriber", name: "Meera Iyer", active: true },
    {
      id: "member_b",
      orgId: "org-clinic",
      role: "prescriber",
      name: "Former Staff",
      active: false,
    },
  ],
});

const routes = {
  "GET /api/session": { body: session(staffUser("operator", null)) },
  "GET /api/workspace": { body: workspace },
  "GET /api/invitations": { body: { pending: [] } },
  "POST /api/invitations": {
    status: 201,
    body: { url: "/join?invite=abc123", expiresAt: 1_900_000_000_000 },
  },
};

describe("staff access", () => {
  it("creates an invitation for the organization's role and shows the link and QR", async () => {
    const calls = stubFetch(routes);
    renderWithApp(<StaffSection />);
    expect(await screen.findByText("LOTUS doesn’t send email")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Invite staff" }));
    await userEvent.click(screen.getByRole("button", { name: "Create invitation" }));
    expect(screen.getByText("Enter their name.")).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText(/^Name/), "Asha Rao");
    await userEvent.type(screen.getByLabelText(/^Email/), "asha@riverside.test");
    await userEvent.click(screen.getByRole("combobox", { name: /Organization/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Riverside Clinic/ }));
    await userEvent.click(screen.getByRole("button", { name: "Create invitation" }));

    const link = await screen.findByRole("textbox", { name: "Invitation link" });
    expect(link).toHaveValue(`${window.location.origin}/join?invite=abc123`);
    expect(screen.getByRole("img", { name: "Invitation link QR code" })).toBeInTheDocument();
    expect(calls.find((call) => call.path === "/api/invitations" && call.body)?.body).toEqual({
      name: "Asha Rao",
      email: "asha@riverside.test",
      orgId: "org-clinic",
      role: "prescriber",
    });
  });

  it("shows each person's status and offers revocation only to active staff", async () => {
    stubFetch(routes);
    renderWithApp(<StaffSection />);
    expect((await screen.findAllByText("Revoked")).length).toBeGreaterThan(0);
    // Each row renders twice: as a table row and as a phone card.
    expect(screen.getAllByRole("button", { name: "Revoke" })).toHaveLength(2);
  });
});

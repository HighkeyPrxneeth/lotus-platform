// Tests for the shared components: loading buttons, field labels and errors, copying hashes,
// table sorting and keyboard use, and the theme toggle.
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Button } from "./components/Button";
import { DataTable } from "./components/DataTable";
import { Field } from "./components/Field";
import { Hash } from "./components/Hash";
import { Input } from "./components/Input";
import { ThemeToggle } from "./components/ThemeToggle";
import { TooltipProvider } from "./components/Tooltip";
import { ThemeProvider } from "./theme";

describe("Button", () => {
  it("disables itself and announces busy while loading", () => {
    render(<Button loading>Register lot</Button>);
    const button = screen.getByRole("button", { name: "Register lot" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
  });
});

describe("Field", () => {
  it("labels its control and links the error message", () => {
    render(
      <Field label="Lot number" error="This lot already exists." hint="As printed on the pack.">
        <Input />
      </Field>,
    );
    const input = screen.getByLabelText("Lot number");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription(/This lot already exists\./);
    expect(screen.getByRole("alert")).toHaveTextContent("This lot already exists.");
  });
});

describe("Hash", () => {
  it("shows a middle-truncated value and copies the full value on click", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const value = "0x8f3a91c2e4b7d06a5f1e2c3b4a5d6e7fb21c";
    render(
      <TooltipProvider>
        <Hash value={value} label="Lot id" />
      </TooltipProvider>,
    );
    const button = screen.getByRole("button", { name: `Copy lot id ${value}` });
    expect(button).toHaveTextContent("0x8f3a…b21c");
    await act(async () => fireEvent.click(button));
    expect(writeText).toHaveBeenCalledWith(value);
    expect((await screen.findAllByText("Lot id copied")).length).toBeGreaterThan(0);
  });
});

describe("DataTable", () => {
  const rows = [
    { id: "a", name: "Beta", units: 5 },
    { id: "b", name: "Alpha", units: 20 },
  ];
  const columns = [
    {
      id: "name",
      header: "Name",
      primary: true,
      sortValue: (r: (typeof rows)[number]) => r.name,
      cell: (r: (typeof rows)[number]) => r.name,
    },
    {
      id: "units",
      header: "Units",
      sortValue: (r: (typeof rows)[number]) => r.units,
      cell: (r: (typeof rows)[number]) => r.units,
    },
  ];

  it("sorts by a column and reports the sort direction", async () => {
    render(<DataTable caption="Lots" columns={columns} rows={rows} rowKey={(r) => r.id} />);
    const table = screen.getByRole("table");
    await userEvent.click(within(table).getByRole("button", { name: /Name/ }));
    const cells = within(table)
      .getAllByRole("row")
      .slice(1)
      .map((row) => within(row).getAllByRole("cell")[0]?.textContent);
    expect(cells).toEqual(["Alpha", "Beta"]);
    expect(within(table).getByRole("columnheader", { name: /Name/ })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
  });

  it("renders the empty state when there are no rows", () => {
    render(
      <DataTable columns={columns} rows={[]} rowKey={(r) => r.id} empty={<p>No lots yet</p>} />,
    );
    expect(screen.getAllByText("No lots yet").length).toBeGreaterThan(0);
  });
});

describe("ThemeToggle", () => {
  it("cycles the theme, applies it to the document and persists the choice", async () => {
    localStorage.clear();
    render(
      <ThemeProvider>
        <TooltipProvider>
          <ThemeToggle />
        </TooltipProvider>
      </ThemeProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: /Switch to dark/ }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem("lotus.theme")).toBe("dark");
  });

  it("keeps working when storage throws", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    render(
      <ThemeProvider>
        <TooltipProvider>
          <ThemeToggle />
        </TooltipProvider>
      </ThemeProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: /Switch to dark/ }));
    expect(document.documentElement.dataset.theme).toBe("dark");
  });
});

describe("DataTable rows", () => {
  const rows = [{ id: "r1" }];
  const columns = [{ id: "id", header: "Id", cell: (row: { id: string }) => row.id }];

  it("opens a clickable row from the keyboard", async () => {
    const opened: string[] = [];
    render(
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        onRowClick={(row) => opened.push(row.id)}
      />,
    );
    const row = screen.getAllByText("r1")[0]!.closest("tr")!;
    row.focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(" ");
    expect(opened).toEqual(["r1", "r1"]);
  });

  it("leaves plain rows out of the tab order", () => {
    render(<DataTable columns={columns} rows={rows} rowKey={(row) => row.id} />);
    expect(screen.getAllByText("r1")[0]!.closest("tr")).not.toHaveAttribute("tabindex");
  });
});

import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import MetricDetail from "./MetricDetail";
import { I18nProvider } from "../i18n";

jest.mock(
  "react-router-dom",
  () => jest.requireActual("../../node_modules/react-router/dist/development/index.js"),
  { virtual: true }
);
jest.mock("recharts", () => ({ ...jest.requireActual("recharts"), ResponsiveContainer: () => null }));

// jsdom does not implement native modal dialogs or the Escape default action.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
    this.querySelector("button")?.focus();
  };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
});

function openAction(label: string, language: "en" | "de" = "en") {
  const remove = jest.fn();
  const disconnect = jest.fn();
  const view = (
    <MemoryRouter initialEntries={["/", "/detail/heartRate"]}>
      <Routes>
        <Route path="/" element={<p>Dashboard</p>} />
        <Route path="/detail/:metric" element={
          <MetricDetail
            dataMap={{ steps: [], calories: [], sleep: [], heartRate: [], weight: [] }}
            onDeleteMetric={remove}
            onDisconnectGoogle={disconnect}
          />
        } />
      </Routes>
    </MemoryRouter>
  );
  render(<I18nProvider language={language}>{view}</I18nProvider>);
  fireEvent.click(screen.getByRole("button", { name: label }));
  const dialog = screen.getByRole("dialog", { name: label });
  expect(within(dialog).getByRole("button", { name: language === "de" ? "Abbrechen" : "Cancel" })).toHaveFocus();
  return { dialog, remove, disconnect };
}

it("renders German text directly and protects it from the host translator", () => {
  const { dialog } = openAction("Daten löschen", "de");
  expect(dialog).toHaveAttribute("translate", "no");
  expect(dialog).toHaveTextContent("Herzfrequenz");
  expect(dialog).toHaveTextContent("Alle gespeicherten Daten für diesen Messwert aus deinem Pod löschen?");
  expect(within(dialog).getByRole("button", { name: "Daten löschen" })).toBeVisible();
});

describe.each(["Delete data", "Disconnect Google"])("%s", label => {
  it.each(["Cancel", "Escape"])("does nothing on %s", method => {
    const { dialog, remove, disconnect } = openAction(label);
    if (method === "Cancel") {
      fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    } else {
      fireEvent(dialog, new Event("cancel", { cancelable: true }));
    }
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: label })).toBeVisible();
    expect(remove).not.toHaveBeenCalled();
    expect(disconnect).not.toHaveBeenCalled();
  });

  it("runs only the confirmed action and returns to the dashboard", async () => {
    const { dialog, remove, disconnect } = openAction(label);
    fireEvent.click(within(dialog).getByRole("button", { name: label }));
    expect(await screen.findByText("Dashboard")).toBeVisible();
    if (label === "Delete data") {
      expect(remove).toHaveBeenCalledTimes(1);
      expect(remove).toHaveBeenCalledWith("heartRate");
      expect(disconnect).not.toHaveBeenCalled();
    } else {
      expect(disconnect).toHaveBeenCalledTimes(1);
      expect(remove).not.toHaveBeenCalled();
    }
  });
});

it("keeps the confirmation visible after a failed deletion", async () => {
  const { dialog, remove } = openAction("Delete data");
  remove.mockRejectedValueOnce(new Error("offline"));
  fireEvent.click(within(dialog).getByRole("button", { name: "Delete data" }));
  expect(await within(dialog).findByRole("alert")).toBeVisible();
  expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeEnabled();
});

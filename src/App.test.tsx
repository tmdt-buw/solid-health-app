import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { getBasePodUrl } from "./utils/getBasePodUrl";
import { loadFitDataFromPod } from "./utils/loadFitDataFromPod";
import { syncGoogleToPod } from "./utils/syncGoogleToPod";
import LoginScreen from "./components/LoginScreen";
import SolidHealthAppEmbed from "./embed/SolidHealthAppEmbed";

// CRA's Jest resolver cannot load the package exports of React Router 7 directly.
// Use its real CommonJS implementation instead of replacing router behavior.
jest.mock(
  "react-router-dom",
  () =>
    jest.requireActual(
      "../node_modules/react-router/dist/development/index.js"
    ),
  { virtual: true }
);

jest.mock("@react-oauth/google", () => ({
  GoogleOAuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useGoogleLogin: () => jest.fn(),
}));

describe("Health App standalone login", () => {
  test("uses the shared compact provider layout", () => {
    render(
      <LoginScreen
        onSolidLogin={jest.fn()}
        languageControl={<label>Language<select aria-label="Language"><option>English</option></select></label>}
      />
    );

    expect(screen.getByRole("heading", { name: "Health App" })).toBeInTheDocument();
    expect(screen.getByText("Suggested providers")).toBeInTheDocument();
    const language = screen.getByLabelText("Language");
    const login = screen.getByRole("button", { name: /Login/i });
    expect(language).toBeInTheDocument();
    expect(login.closest("footer")?.firstElementChild).toContainElement(language);
    expect(login.closest("footer")?.lastElementChild).toBe(login);
    expect(screen.queryByText("No Solid Pod yet?")).not.toBeInTheDocument();
  });

  test("starts login with the selected TMDT provider", () => {
    const onSolidLogin = jest.fn();
    render(<LoginScreen onSolidLogin={onSolidLogin} />);

    fireEvent.click(screen.getByRole("button", { name: /Login/i }));

    expect(onSolidLogin).toHaveBeenCalledWith(
      "https://solid-community-server.tmdt.info"
    );
  });

  test("keeps standalone chrome out of the embed", async () => {
    const { container } = render(<SolidHealthAppEmbed />);

    await screen.findByText("Solid login is managed by Solid Dataspace");
    await waitFor(() => {
      expect(container.querySelector(".solid-health-header")).not.toBeInTheDocument();
      expect(container.querySelector(".solid-health-footer")).not.toBeInTheDocument();
      expect(container.querySelector(".language-select")).not.toBeInTheDocument();
    });
  });
});

jest.mock("./utils/getBasePodUrl", () => ({ getBasePodUrl: jest.fn() }));
jest.mock("./utils/loadFitDataFromPod", () => ({ loadFitDataFromPod: jest.fn() }));
jest.mock("./utils/syncGoogleToPod", () => ({ syncGoogleToPod: jest.fn() }));

test("reads existing Pod metrics without Google and isolates tokens across a Solid account switch", async () => {
  const alice = "https://test.example/alice/profile/card#me";
  const bob = "https://test.example/bob/profile/card#me";
  const root = (id: string) => id.split("profile/")[0];
  localStorage.setItem("googleToken", "unbound-legacy-token");
  sessionStorage.setItem("health.googleToken:" + alice, JSON.stringify({
    token: "alice-only", expiresAt: Date.now() + 60000,
  }));
  (getBasePodUrl as jest.Mock).mockImplementation(root);
  (loadFitDataFromPod as jest.Mock).mockResolvedValue([]);
  (syncGoogleToPod as jest.Mock).mockResolvedValue(undefined);
  const view = render(<SolidHealthAppEmbed webId={alice} />);
  await waitFor(() => expect(syncGoogleToPod).toHaveBeenCalledWith(
    root(alice), "alice-only", expect.anything(), expect.any(Function)
  ));
  const aliceFetch = (syncGoogleToPod as jest.Mock).mock.calls[0][3];
  view.rerender(<SolidHealthAppEmbed webId={bob} />);
  await waitFor(() => expect(loadFitDataFromPod).toHaveBeenCalledWith(
    root(bob) + "health/steps.ttl", "steps", expect.any(Function)
  ));
  expect(screen.queryByRole("heading", { name: "Connect Google Fit" })).toBeNull();
  expect((syncGoogleToPod as jest.Mock).mock.calls.every(([pod, token]) => pod === root(alice) && token === "alice-only")).toBe(true);
  await expect(aliceFetch("https://test.example/alice/health/")).rejects.toThrow("Solid account changed");
  expect(localStorage.getItem("googleToken")).toBeNull();
  sessionStorage.clear();
});

import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AuthProvider } from "@/lib/auth-context";
import { clearStoredToken, setStoredToken } from "@/lib/api/client";

let mockPathname = "/course/catalog";
const replaceCalls: string[] = [];

mock.module("next/navigation", () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({
    replace: (url: string) => {
      replaceCalls.push(url);
    },
    push: (url: string) => {
      replaceCalls.push(url);
    },
  }),
}));

import { RouteGuard } from "./route-guard";
import LoginPage from "@/app/login/page";

describe("Auth & RouteGuard", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    replaceCalls.length = 0;
    mockPathname = "/course/catalog";
    localStorage.clear();
    clearStoredToken();
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
    localStorage.clear();
    clearStoredToken();
  });

  it("redirects unauthenticated user from protected route to /auth/login", async () => {
    mockPathname = "/learn/c1/l1";
    render(
      <AuthProvider>
        <RouteGuard>
          <div>Protected Lesson</div>
        </RouteGuard>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(replaceCalls.length).toBeGreaterThan(0);
    });
    expect(replaceCalls[0]).toContain("/auth/login");
    expect(screen.queryByText("Protected Lesson")).not.toBeInTheDocument();
  });

  it("redirects Learner away from /admin to /course/catalog", async () => {
    mockPathname = "/admin/categories";
    setStoredToken("learner-token");

    globalThis.fetch = mock(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/v1/auth/me")) {
        return new Response(
          JSON.stringify({ data: { userId: "u-1", role: "Learner" } }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          data: {
            id: "u-1",
            email: "learner@lurnkode.dev",
            fullName: "Learner One",
            role: "Learner",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as unknown as typeof fetch;

    render(
      <AuthProvider>
        <RouteGuard>
          <div>Admin Panel</div>
        </RouteGuard>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(replaceCalls).toContain("/course/catalog");
    });
    expect(screen.queryByText("Admin Panel")).not.toBeInTheDocument();
  });

  it("renders protected content for Admin on /admin", async () => {
    mockPathname = "/admin/categories";
    setStoredToken("admin-token");

    globalThis.fetch = mock(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/v1/auth/me")) {
        return new Response(
          JSON.stringify({ data: { userId: "u-admin", role: "Admin" } }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          data: {
            id: "u-admin",
            email: "admin@lurnkode.dev",
            fullName: "Admin User",
            role: "Admin",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as unknown as typeof fetch;

    render(
      <AuthProvider>
        <RouteGuard>
          <div>Admin Panel</div>
        </RouteGuard>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Admin Panel")).toBeInTheDocument();
    });
    expect(replaceCalls).toEqual([]);
  });

  it("validates empty login form and logs in successfully", async () => {
    mockPathname = "/auth/login";
    globalThis.fetch = mock(async (input: RequestInfo | URL) => {
      if (String(input).endsWith("/api/v1/auth/login")) {
        return new Response(
          JSON.stringify({
            data: {
              accessToken: "new-jwt",
              user: {
                id: "u-1",
                email: "student@lurnkode.dev",
                fullName: "Student A",
                role: "Learner",
              },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ data: null }), { status: 404 });
    }) as unknown as typeof fetch;

    render(
      <AuthProvider>
        <LoginPage />
      </AuthProvider>
    );

    const submitBtn = screen.getByRole("button", { name: /sign in/i });
    const form = submitBtn.closest("form");
    expect(form).not.toBeNull();
    fireEvent.submit(form!);
    expect(
      await screen.findByText("Please enter both email and password.")
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: "student@lurnkode.dev" },
    });
    fireEvent.change(screen.getByLabelText(/password/i), {
      target: { value: "secret123" },
    });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(replaceCalls).toContain("/course/catalog");
    });
  });
});

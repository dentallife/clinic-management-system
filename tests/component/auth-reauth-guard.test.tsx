import * as React from "react"
import { useState } from "react"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, test, vi } from "vitest"
import { MemoryRouter, Route, Routes } from "react-router"
import { RequireAuthentication, RequireCapability } from "@/app/guards"
import { AuthContext } from "@/features/auth/providers/auth-context"
import type { AuthState } from "@/features/auth/api/types"
import {
  _resetCriticalOperationsForTests,
  beginCriticalOperation,
} from "@/shared/lib/critical-operations"

function readyState(userId = "user-a"): AuthState {
  return {
    status: "ready",
    userId,
    access: {
      role: "staff",
      fullName: "Test User",
      email: "staff@dentallife.test",
      designation: "Dentist",
    },
  }
}

function FormProbe() {
  const [value, setValue] = useState("")
  return (
    <main>
      <h1>Form heading</h1>
      <label>
        Draft note
        <input
          aria-label="Draft note"
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
      </label>
    </main>
  )
}

function renderGuard(initial: AuthState) {
  const signOut = vi.fn(async () => {})
  const ui = (state: AuthState) => (
    <React.StrictMode>
    <AuthContext.Provider
      value={{
        state,
        signOut,
        refreshAccess: vi.fn(async () => {}),
        completeRecovery: vi.fn(async () => {}),
      }}
    >
      <MemoryRouter initialEntries={["/patients/new"]}>
        <Routes>
          <Route element={<RequireAuthentication />}>
            <Route element={<RequireCapability capability="patients.manage" />}>
              <Route path="/patients/new" element={<FormProbe />} />
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>
    </React.StrictMode>
  )
  const utils = render(ui(initial))
  return {
    ...utils,
    signOut,
    rerenderState: (state: AuthState) => utils.rerender(ui(state)),
  }
}

describe("RequireAuthentication suspended workspace (reauthentication)", () => {
  afterEach(() => {
    _resetCriticalOperationsForTests()
    vi.restoreAllMocks()
  })

  test("expiry with active critical operations suspends inert and resumes same-user without remount", async () => {
    const user = userEvent.setup()
    const endOperation = beginCriticalOperation("unsaved-form")
    try {
      const { rerenderState } = renderGuard(readyState())
      const input = screen.getByLabelText("Draft note") as HTMLInputElement
      await user.type(input, "clinical draft")

      rerenderState({ status: "signed_out", reason: "expired" })

      expect(screen.getByRole("dialog")).toBeInTheDocument()
      expect(
        screen.getByText(/Unsaved work stays on this screen/),
      ).toBeInTheDocument()
      // Previous account's email is prefilled for same-user reauth.
      // (LoginCard is lazy now — await its chunk.)
      expect(await screen.findByLabelText(/^email$/i)).toHaveValue(
        "staff@dentallife.test",
      )
      // The workspace neither unmounted nor lost its typed value.
      expect(document.contains(input)).toBe(true)
      expect(input.value).toBe("clinical draft")
      expect(input.closest("[inert]")).not.toBeNull()

      // Escape must not dismiss the overlay.
      await user.keyboard("{Escape}")
      expect(screen.getByRole("dialog")).toBeInTheDocument()

      rerenderState(readyState())
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
      expect(screen.getByLabelText("Draft note")).toBe(input)
      expect(input.value).toBe("clinical draft")
    } finally {
      endOperation()
    }
  })

  test("resume with a different user destroys the suspended workspace", async () => {
    const user = userEvent.setup()
    const endOperation = beginCriticalOperation("unsaved-form")
    try {
      const { rerenderState } = renderGuard(readyState())
      const input = screen.getByLabelText("Draft note")
      await user.type(input, "clinical draft")

      rerenderState({ status: "signed_out", reason: "expired" })
      expect(document.contains(input)).toBe(true)

      rerenderState(readyState("user-b"))
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
      const fresh = screen.getByLabelText("Draft note")
      expect(fresh).not.toBe(input)
      expect(fresh).toHaveValue("")
    } finally {
      endOperation()
    }
  })

  test("expiry without critical operations shows the normal sign-in screen and destroys the workspace", async () => {
    const user = userEvent.setup()
    const { rerenderState } = renderGuard(readyState())
    await user.type(screen.getByLabelText("Draft note"), "clinical draft")

    rerenderState({ status: "signed_out", reason: "expired" })

    expect(screen.queryByLabelText("Draft note")).toBeNull()
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(
      screen.getByRole("heading", { name: /welcome back/i }),
    ).toBeInTheDocument()
    expect(screen.getByText(/were not saved/)).toBeInTheDocument()
  })

  test("plain signed_out (explicit sign-out) never suspends, even with critical operations", async () => {
    const user = userEvent.setup()
    const endOperation = beginCriticalOperation("unsaved-form")
    try {
      const { rerenderState } = renderGuard(readyState())
      await user.type(screen.getByLabelText("Draft note"), "clinical draft")

      rerenderState({ status: "signed_out" })

      expect(screen.queryByLabelText("Draft note")).toBeNull()
      expect(screen.queryByRole("dialog")).toBeNull()
      expect(
        screen.getByRole("heading", { name: /welcome back/i }),
      ).toBeInTheDocument()
    } finally {
      endOperation()
    }
  })

  test("blocked destroys the suspended workspace", async () => {
    const user = userEvent.setup()
    const endOperation = beginCriticalOperation("unsaved-form")
    try {
      const { rerenderState } = renderGuard(readyState())
      await user.type(screen.getByLabelText("Draft note"), "clinical draft")

      rerenderState({ status: "signed_out", reason: "expired" })
      expect(screen.getByRole("dialog")).toBeInTheDocument()

      rerenderState({
        status: "blocked",
        reason: "deactivated",
        email: "staff@dentallife.test",
        refreshing: false,
      })
      expect(screen.queryByLabelText("Draft note")).toBeNull()
      expect(screen.queryByRole("dialog")).toBeNull()
      // (AccessStatusScreen is lazy now — await its chunk.)
      expect(await screen.findByText("Account deactivated")).toBeInTheDocument()
    } finally {
      endOperation()
    }
  })

  test("discard action performs explicit sign-out", async () => {
    const user = userEvent.setup()
    const endOperation = beginCriticalOperation("unsaved-form")
    try {
      const { rerenderState, signOut } = renderGuard(readyState())
      rerenderState({ status: "signed_out", reason: "expired" })
      await user.click(
        screen.getByRole("button", { name: /sign out and discard/i }),
      )
      expect(signOut).toHaveBeenCalledTimes(1)
    } finally {
      endOperation()
    }
  })
})

import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LessonSubmissionCard } from "./lesson-submission-card";

afterEach(() => {
  cleanup();
});

describe("LessonSubmissionCard", () => {
  test("renders previous submissions and disables Submit Attempt when empty", () => {
    render(<LessonSubmissionCard lessonTitle="Binary Search Lab" />);

    expect(screen.getByText(/Status & Feedback/i)).toBeTruthy();
    expect(screen.getByText(/solution_v1\.py/i)).toBeTruthy();

    const submitBtn = screen.getByRole("button", { name: /Submit Attempt/i }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);
  });

  test("submits a text answer and appends a new Attempt #2 to history", async () => {
    render(<LessonSubmissionCard lessonTitle="Binary Search Lab" />);

    const textarea = screen.getByPlaceholderText(/Type your solution or text answer here/i);
    fireEvent.change(textarea, { target: { value: "Implemented O(log n) iterative search." } });

    const submitBtn = screen.getByRole("button", { name: /Submit Attempt/i }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(false);
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText(/Attempt #2/i)).toBeTruthy();
      expect(screen.getByText(/Implemented O\(log n\) iterative search\./i)).toBeTruthy();
    });
  });
});

import { afterEach, describe, expect, it } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import { CourseCard } from "./course-card";
import type { Course } from "@/types/course";

const baseCourse: Course = {
  id: "10000000-0000-4000-8000-000000000002",
  slug: "dynamic-programming-patterns",
  title: "Dynamic Programming Patterns",
  description: "Master memoization, tabulation, and state compression.",
  instructor: "Dr. Alan Turing",
  status: "not_enrolled",
  progress: 0,
  category: "Algorithms & DSA",
  createdAt: "2026-01-01T00:00:00Z",
};

describe("CourseCard", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders a truncated prerequisite badge when prerequisites exist and omits it when empty", () => {
    const { rerender } = render(
      <CourseCard
        course={{
          ...baseCourse,
          prerequisites: [
            {
              id: "prereq-0",
              title: "Algorithms & Data Structures Mastery",
              isCompleted: false,
            },
            {
              id: "prereq-1",
              title: "Discrete Mathematics",
              isCompleted: false,
            },
          ],
        }}
      />
    );

    const badge = screen.getByText(/Recommended:/i);
    expect(badge).toBeTruthy();
    expect(badge.textContent).toContain("Algorithms & Data Structures Mastery");
    expect(badge.textContent).toContain("Discrete Mathematics");
    expect(badge.className).toContain("truncate");

    rerender(<CourseCard course={{ ...baseCourse, prerequisites: [] }} />);
    expect(screen.queryByText(/Recommended:/i)).toBeNull();
  });
});

import { describe, it, expect } from "vitest";
import { computeProgrammingScore, type TestCaseSpec, type TestResultReport } from "../../services/programming-grading.service";

describe("Programming Grading Engine", () => {
  const specs: TestCaseSpec[] = [
    { id: "test_1", weight: 2, hidden: false },
    { id: "test_2", weight: 3, hidden: true },
  ];

  it("awards full points when all test cases pass with AC", () => {
    const reports: TestResultReport[] = [
      { testCaseId: "test_1", status: "AC" },
      { testCaseId: "test_2", status: "AC" },
    ];
    const result = computeProgrammingScore(specs, reports, 50);
    expect(result.score).toBe(50);
    expect(result.finalStatus).toBe("AC");
    expect(result.passedTests).toBe(2);
  });

  it("calculates partial credit proportionally by passed / total test cases", () => {
    // 1 of 2 test cases passes (1 / 2 * 50 = 25 points)
    const reports: TestResultReport[] = [
      { testCaseId: "test_1", status: "AC" },
      { testCaseId: "test_2", status: "WA" },
    ];
    const result = computeProgrammingScore(specs, reports, 50);
    expect(result.score).toBe(25);
    expect(result.finalStatus).toBe("WA");
  });

  it("handles runtime error and timeout status codes", () => {
    const reports: TestResultReport[] = [
      { testCaseId: "test_1", status: "RE" },
      { testCaseId: "test_2", status: "TLE" },
    ];
    const result = computeProgrammingScore(specs, reports, 50);
    expect(result.score).toBe(0);
    expect(result.finalStatus).toBe("RE");
  });

  it("accepts proposal RTE verdict alias", () => {
    const reports: TestResultReport[] = [
      { testCaseId: "test_1", status: "RTE" },
      { testCaseId: "test_2", status: "AC" },
    ];
    const result = computeProgrammingScore(specs, reports, 50);
    // 1 of 2 passes (1 / 2 * 50 = 25 points), first failure is RTE
    expect(result.score).toBe(25);
    expect(result.finalStatus).toBe("RTE");
  });

  it("enforces score bounds between 0 and maxPoints", () => {
    const emptySpecs: TestCaseSpec[] = [];
    const emptyResult = computeProgrammingScore(emptySpecs, [], 100);
    expect(emptyResult.score).toBe(0);
  });
});


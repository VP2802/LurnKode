import { describe, it, expect } from "vitest";
import {
  gradeMcq,
  computeProgrammingScore,
  type TestCaseSpec,
  type TestResultReport,
} from "../../services/grading.service";

describe("gradeMcq", () => {
  it("correct single answer gets full points", () => {
    expect(gradeMcq(["a"], ["a"], 10)).toEqual({ score: 10, status: "correct" });
  });

  it("wrong single answer gets 0", () => {
    expect(gradeMcq(["b"], ["a"], 10)).toEqual({ score: 0, status: "incorrect" });
  });

  it("empty selection gets 0", () => {
    expect(gradeMcq([], ["a"], 10)).toEqual({ score: 0, status: "incorrect" });
  });

  it("multiple: exact match in any order is correct", () => {
    expect(gradeMcq(["b", "a"], ["a", "b"], 10)).toEqual({ score: 10, status: "correct" });
  });

  it("multiple: selecting a strict subset of correct options with no wrong options is partially_correct", () => {
    expect(gradeMcq(["a"], ["a", "b"], 10)).toEqual({ score: 5, status: "partially_correct" });
    expect(gradeMcq(["a"], ["a", "b"], 5)).toEqual({ score: 2.5, status: "partially_correct" });
  });

  it("multiple: extra wrong option is incorrect", () => {
    expect(gradeMcq(["a", "b", "c"], ["a", "b"], 10)).toEqual({ score: 0, status: "incorrect" });
  });

  it("duplicate selections are ignored", () => {
    expect(gradeMcq(["a", "a"], ["a"], 10)).toEqual({ score: 10, status: "correct" });
  });

  it("empty answer key never awards points", () => {
    expect(gradeMcq([], [], 10)).toEqual({ score: 0, status: "incorrect" });
  });
});

describe("computeProgrammingScore", () => {
  const specs: TestCaseSpec[] = [
    { id: "tc_1", weight: 1, hidden: false },
    { id: "tc_2", weight: 2, hidden: true },
    { id: "tc_3", weight: 1, hidden: true },
  ];

  it("all test cases passed (AC) gives full score and AC status", () => {
    const results: TestResultReport[] = [
      { testCaseId: "tc_1", status: "AC" },
      { testCaseId: "tc_2", status: "AC" },
      { testCaseId: "tc_3", status: "AC" },
    ];

    const res = computeProgrammingScore(specs, results, 100);
    expect(res).toEqual({
      score: 100,
      maxScore: 100,
      finalStatus: "AC",
      passedTests: 3,
      totalTests: 3,
    });
  });

  it("partial score based on passed / total test cases", () => {
    // 2 of 3 test cases pass -> (2 / 3) * 100 = 66.67
    const results: TestResultReport[] = [
      { testCaseId: "tc_1", status: "AC" },
      { testCaseId: "tc_2", status: "AC" },
      { testCaseId: "tc_3", status: "WA" },
    ];

    const res = computeProgrammingScore(specs, results, 100);
    expect(res).toEqual({
      score: 66.67,
      maxScore: 100,
      finalStatus: "WA",
      passedTests: 2,
      totalTests: 3,
    });
  });

  it("reflects runtime error or TLE as final status when failed", () => {
    const results: TestResultReport[] = [
      { testCaseId: "tc_1", status: "TLE" },
      { testCaseId: "tc_2", status: "AC" },
      { testCaseId: "tc_3", status: "AC" },
    ];

    const res = computeProgrammingScore(specs, results, 100);
    expect(res.finalStatus).toBe("TLE");
    expect(res.score).toBe(66.67);
    expect(res.passedTests).toBe(2);
  });

  it("zero score when all tests fail", () => {
    const results: TestResultReport[] = [
      { testCaseId: "tc_1", status: "WA" },
      { testCaseId: "tc_2", status: "RE" },
      { testCaseId: "tc_3", status: "TLE" },
    ];

    const res = computeProgrammingScore(specs, results, 100);
    expect(res.score).toBe(0);
    expect(res.finalStatus).toBe("WA");
    expect(res.passedTests).toBe(0);
  });

  it("handles missing test case reports gracefully", () => {
    const results: TestResultReport[] = [
      { testCaseId: "tc_1", status: "AC" },
      // tc_2 and tc_3 missing
    ];

    const res = computeProgrammingScore(specs, results, 100);
    expect(res.score).toBe(33.33);
    expect(res.finalStatus).toBe("WA");
    expect(res.passedTests).toBe(1);
  });
});


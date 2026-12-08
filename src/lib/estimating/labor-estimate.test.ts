import { describe, expect, it } from "vitest";

import {
  buildLaborComparison,
  clientRate,
  lineCost,
  lineFee,
  mergeLaborEstimateLines,
  resolvedBudgetHours,
  sumLaborComparison,
} from "@/lib/estimating/labor-estimate";
import type { Employee, Project, ProjectLaborEstimate, TimeEntry } from "@/types";

function line(
  partial: Partial<ProjectLaborEstimate> & Pick<ProjectLaborEstimate, "role" | "hours">,
): ProjectLaborEstimate {
  return {
    id: partial.id ?? partial.role,
    project_id: partial.project_id ?? "job-1",
    cost_rate: partial.cost_rate ?? 0,
    markup_percent: partial.markup_percent ?? 150,
    sort_order: partial.sort_order ?? 0,
    ...partial,
  };
}

function project(id: string, hours: number, parentId?: string): Project {
  return {
    id,
    project_name: id,
    client_name: "Hankin",
    phase: "Schematic Design",
    budgeted_design_hours: hours,
    active: true,
    parent_project_id: parentId,
    is_change_order: Boolean(parentId),
  };
}

describe("labor estimate math", () => {
  it("treats 150% markup as 2.5 times cost", () => {
    expect(clientRate(116, 150)).toBe(290);
    expect(lineCost(15, 116)).toBe(1740);
    expect(lineFee(15, 116, 150)).toBe(4350);
    expect(lineFee(20, 74, 150)).toBe(3700);
    expect(lineFee(40, 60, 150)).toBe(6000);
  });

  it("combines timesheet hours by role and ignores category", () => {
    const lines = [
      line({ role: "Principal", hours: 15, cost_rate: 116, sort_order: 0 }),
      line({ role: "Landscape Designer", hours: 40, cost_rate: 60, sort_order: 1 }),
    ];
    const employees = [
      { id: "a", role: "Principal" },
      { id: "b", role: "principal" },
      { id: "c", role: "Design Assistant" },
    ] as Employee[];
    const entries = [
      { project_id: "job-1", employee_id: "a", hours: 6, allocation_category_id: "design" },
      { project_id: "job-1", employee_id: "a", hours: 4, allocation_category_id: "meetings" },
      { project_id: "job-1", employee_id: "b", hours: 2, allocation_category_id: "design" },
      { project_id: "job-1", employee_id: "c", hours: 3, allocation_category_id: "design" },
      { project_id: "other", employee_id: "a", hours: 8, allocation_category_id: "design" },
    ] as TimeEntry[];

    const rows = buildLaborComparison(lines, entries, employees, "job-1", [
      { role: "Design Assistant", cost_rate: 40, markup_percent: 150 },
    ]);
    expect(rows.map((row) => [row.role, row.actualHours, row.onEstimate])).toEqual([
      ["Principal", 12, true],
      ["Landscape Designer", 0, true],
      ["Design Assistant", 3, false],
    ]);
    expect(rows[0]?.remainingHours).toBe(3);
    expect(rows[0]?.actualCost).toBe(1392);
    expect(rows[2]?.actualFee).toBe(300);
    expect(sumLaborComparison(rows).estimatedHours).toBe(55);
  });

  it("uses the estimate total when a project has lines", () => {
    const lines = [
      line({ project_id: "base", role: "Principal", hours: 10 }),
      line({ project_id: "co", role: "Principal", hours: 4 }),
    ];
    const budget = resolvedBudgetHours(
      project("base", 99),
      [project("base", 99), project("co", 5, "base")],
      lines,
    );
    expect(budget).toMatchObject({ base: 10, changeOrders: 4, total: 14, fromEstimate: true });
  });

  it("falls back to the single budget field when there is no estimate", () => {
    const budget = resolvedBudgetHours(project("base", 80), [project("base", 80)], []);
    expect(budget).toMatchObject({ base: 80, total: 80, fromEstimate: false });
  });

  it("adds hours when merging the same role", () => {
    const merged = mergeLaborEstimateLines(
      [
        line({ id: "1", project_id: "target", role: "Principal", hours: 10, cost_rate: 116 }),
        line({ id: "2", project_id: "source", role: "principal", hours: 5, cost_rate: 90 }),
        line({ id: "3", project_id: "source", role: "Intern", hours: 8, cost_rate: 40 }),
      ],
      "source",
      "target",
    );
    expect(merged.map((entry) => [entry.project_id, entry.role, entry.hours, entry.cost_rate])).toEqual([
      ["target", "Principal", 15, 116],
      ["target", "Intern", 8, 40],
    ]);
  });
});

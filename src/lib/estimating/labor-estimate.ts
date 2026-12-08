import { getChangeOrdersForParent, isParentProject } from "@/lib/change-orders";
import type { Employee, LaborRate, Project, ProjectLaborEstimate, TimeEntry } from "@/types";

export function roleKey(role: string): string {
  return role.trim().toLowerCase();
}

export function roundHours(hours: number): number {
  if (!Number.isFinite(hours)) return 0;
  return Math.round(hours * 100) / 100;
}

export function roundMoney(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * 100) / 100;
}

/** 150% markup means the client rate is 2.5× the cost rate. */
export function clientRate(costRate: number, markupPercent: number): number {
  const cost = Number.isFinite(costRate) ? costRate : 0;
  const markup = Number.isFinite(markupPercent) ? markupPercent : 0;
  return roundMoney(cost * (1 + markup / 100));
}

export function lineCost(hours: number, costRate: number): number {
  return roundMoney(roundHours(hours) * (Number.isFinite(costRate) ? costRate : 0));
}

export function lineFee(hours: number, costRate: number, markupPercent: number): number {
  return roundMoney(roundHours(hours) * clientRate(costRate, markupPercent));
}

export function resolveLaborRates(raw: unknown): LaborRate[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const rates: LaborRate[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    const role = typeof record.role === "string" ? record.role.trim() : "";
    if (!role) continue;
    const key = roleKey(role);
    if (seen.has(key)) continue;
    seen.add(key);
    const cost = Number(record.cost_rate);
    const markup = Number(record.markup_percent);
    rates.push({
      role,
      cost_rate: Number.isFinite(cost) && cost > 0 ? roundMoney(cost) : 0,
      markup_percent: Number.isFinite(markup) ? roundMoney(markup) : 0,
    });
  }
  return rates;
}

export function rateForRole(rates: LaborRate[], role: string): LaborRate | undefined {
  const key = roleKey(role);
  return rates.find((rate) => roleKey(rate.role) === key);
}

export function snapshotRate(
  rates: LaborRate[],
  role: string,
): { cost_rate: number; markup_percent: number } {
  const found = rateForRole(rates, role);
  if (!found) return { cost_rate: 0, markup_percent: 150 };
  return { cost_rate: found.cost_rate, markup_percent: found.markup_percent };
}

export function upsertLaborRate(rates: LaborRate[], next: LaborRate): LaborRate[] {
  const role = next.role.trim();
  if (!role) return rates;
  const key = roleKey(role);
  const without = rates.filter((rate) => roleKey(rate.role) !== key);
  const cost = Number.isFinite(next.cost_rate) ? roundMoney(Math.max(0, next.cost_rate)) : 0;
  const markup = Number.isFinite(next.markup_percent) ? roundMoney(next.markup_percent) : 0;
  if (cost === 0 && markup === 0) return without;
  return [...without, { role, cost_rate: cost, markup_percent: markup }];
}

export function linesForProject(
  lines: ProjectLaborEstimate[],
  projectId: string,
): ProjectLaborEstimate[] {
  return lines
    .filter((line) => line.project_id === projectId)
    .sort((a, b) => a.sort_order - b.sort_order || a.role.localeCompare(b.role));
}

/** Hours from the labor estimate when the project has one; otherwise the single budget field. */
export function budgetedHoursForProject(
  projectId: string,
  fallbackHours: number,
  lines: ProjectLaborEstimate[],
): number {
  const own = linesForProject(lines, projectId);
  if (own.length === 0) return roundHours(fallbackHours);
  return roundHours(own.reduce((sum, line) => sum + line.hours, 0));
}

export function resolvedBudgetHours(
  project: Project,
  projects: Project[],
  lines: ProjectLaborEstimate[],
): {
  base: number;
  changeOrders: number;
  total: number;
  fromEstimate: boolean;
} {
  const fromEstimate = lines.some((line) => line.project_id === project.id);
  const base = budgetedHoursForProject(project.id, project.budgeted_design_hours, lines);
  const changeOrders = isParentProject(project)
    ? getChangeOrdersForParent(projects, project.id).reduce(
        (sum, changeOrder) =>
          sum + budgetedHoursForProject(changeOrder.id, changeOrder.budgeted_design_hours, lines),
        0,
      )
    : 0;
  return {
    base,
    changeOrders: roundHours(changeOrders),
    total: roundHours(base + changeOrders),
    fromEstimate,
  };
}

export interface LaborComparisonRow {
  role: string;
  estimatedHours: number;
  actualHours: number;
  remainingHours: number;
  costRate: number;
  markupPercent: number;
  estimatedCost: number;
  actualCost: number;
  estimatedFee: number;
  actualFee: number;
  onEstimate: boolean;
}

export interface LaborComparisonTotals {
  estimatedHours: number;
  actualHours: number;
  remainingHours: number;
  estimatedCost: number;
  actualCost: number;
  estimatedFee: number;
  actualFee: number;
}

function rowFromHours(
  role: string,
  estimatedHours: number,
  actualHours: number,
  costRate: number,
  markupPercent: number,
  onEstimate: boolean,
): LaborComparisonRow {
  return {
    role,
    estimatedHours: roundHours(estimatedHours),
    actualHours: roundHours(actualHours),
    remainingHours: roundHours(estimatedHours - actualHours),
    costRate,
    markupPercent,
    estimatedCost: lineCost(estimatedHours, costRate),
    actualCost: lineCost(actualHours, costRate),
    estimatedFee: lineFee(estimatedHours, costRate, markupPercent),
    actualFee: lineFee(actualHours, costRate, markupPercent),
    onEstimate,
  };
}

/**
 * Compare a project's role estimate with timesheet hours.
 * Hours are combined by the person's job title. Timesheet categories are ignored.
 */
export function buildLaborComparison(
  lines: ProjectLaborEstimate[],
  entries: TimeEntry[],
  employees: Employee[],
  projectId: string,
  rates: LaborRate[] = [],
): LaborComparisonRow[] {
  const actualByRole = new Map<string, { role: string; hours: number }>();
  const employeeRole = new Map(employees.map((employee) => [employee.id, employee.role]));

  for (const entry of entries) {
    if (entry.project_id !== projectId || entry.hours <= 0) continue;
    const role = employeeRole.get(entry.employee_id)?.trim() || "Unassigned";
    const key = roleKey(role);
    const current = actualByRole.get(key) ?? { role, hours: 0 };
    current.hours = roundHours(current.hours + entry.hours);
    actualByRole.set(key, current);
  }

  const rows: LaborComparisonRow[] = [];
  const used = new Set<string>();
  for (const line of linesForProject(lines, projectId)) {
    const key = roleKey(line.role);
    used.add(key);
    rows.push(
      rowFromHours(
        line.role,
        line.hours,
        actualByRole.get(key)?.hours ?? 0,
        line.cost_rate,
        line.markup_percent,
        true,
      ),
    );
  }

  const unmatched = [...actualByRole.entries()]
    .filter(([key]) => !used.has(key))
    .sort((a, b) => a[1].role.localeCompare(b[1].role));
  for (const [, actual] of unmatched) {
    const rate = snapshotRate(rates, actual.role);
    const known = rateForRole(rates, actual.role);
    rows.push(
      rowFromHours(
        actual.role,
        0,
        actual.hours,
        known ? rate.cost_rate : 0,
        known ? rate.markup_percent : 0,
        false,
      ),
    );
  }

  return rows;
}

export function sumLaborComparison(rows: LaborComparisonRow[]): LaborComparisonTotals {
  return rows.reduce(
    (totals, row) => ({
      estimatedHours: roundHours(totals.estimatedHours + row.estimatedHours),
      actualHours: roundHours(totals.actualHours + row.actualHours),
      remainingHours: roundHours(totals.remainingHours + row.remainingHours),
      estimatedCost: roundMoney(totals.estimatedCost + row.estimatedCost),
      actualCost: roundMoney(totals.actualCost + row.actualCost),
      estimatedFee: roundMoney(totals.estimatedFee + row.estimatedFee),
      actualFee: roundMoney(totals.actualFee + row.actualFee),
    }),
    {
      estimatedHours: 0,
      actualHours: 0,
      remainingHours: 0,
      estimatedCost: 0,
      actualCost: 0,
      estimatedFee: 0,
      actualFee: 0,
    },
  );
}

/** Combine two projects' role lines. Matching roles add hours and keep the target rate. */
export function mergeLaborEstimateLines(
  lines: ProjectLaborEstimate[],
  sourceId: string,
  targetId: string,
): ProjectLaborEstimate[] {
  if (sourceId === targetId) return lines;
  const rest = lines.filter((line) => line.project_id !== sourceId && line.project_id !== targetId);
  const merged = linesForProject(lines, targetId).map((line) => ({ ...line }));
  for (const line of linesForProject(lines, sourceId)) {
    const key = roleKey(line.role);
    const existing = merged.find((candidate) => roleKey(candidate.role) === key);
    if (existing) {
      existing.hours = roundHours(existing.hours + line.hours);
    } else {
      merged.push({ ...line, project_id: targetId, sort_order: merged.length });
    }
  }
  return [...rest, ...merged];
}

export function formatLaborMoney(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(roundMoney(amount));
}

"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useScheduling } from "@/context/scheduling-context";
import { getChangeOrdersForParent, isChangeOrder, isParentProject } from "@/lib/change-orders";
import {
  buildLaborComparison,
  clientRate,
  formatLaborMoney,
  lineCost,
  lineFee,
  linesForProject,
  resolvedBudgetHours,
  roleKey,
  snapshotRate,
  sumLaborComparison,
  type LaborComparisonTotals,
} from "@/lib/estimating/labor-estimate";
import { formatProjectHours } from "@/lib/project-format";
import { getJobRoleOptions } from "@/lib/team-options";
import type { Project, ProjectLaborEstimate } from "@/types";

interface ProjectEstimateTabProps {
  project: Project;
  projects: Project[];
  canEdit: boolean;
}

function newId(): string {
  return crypto.randomUUID();
}

function TotalsStrip({ totals }: { totals: LaborComparisonTotals }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <div>
        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Hours</p>
        <p className="text-lg font-bold tabular-nums">{formatProjectHours(totals.estimatedHours)}h</p>
        <p className="text-xs text-muted-foreground">
          {formatProjectHours(totals.actualHours)}h logged
        </p>
      </div>
      <div>
        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Remaining</p>
        <p className={`text-lg font-bold tabular-nums ${totals.remainingHours < 0 ? "text-red-600" : ""}`}>
          {formatProjectHours(totals.remainingHours)}h
        </p>
      </div>
      <div>
        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Cost</p>
        <p className="text-lg font-bold tabular-nums">{formatLaborMoney(totals.estimatedCost)}</p>
        <p className="text-xs text-muted-foreground">{formatLaborMoney(totals.actualCost)} actual</p>
      </div>
      <div>
        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Client fee</p>
        <p className="text-lg font-bold tabular-nums">{formatLaborMoney(totals.estimatedFee)}</p>
        <p className="text-xs text-muted-foreground">{formatLaborMoney(totals.actualFee)} actual</p>
      </div>
    </div>
  );
}

export function ProjectEstimateTab({ project, projects, canEdit }: ProjectEstimateTabProps) {
  const { laborEstimates, employees, timeEntries, settings, replaceProjectLaborEstimates } =
    useScheduling();
  const saved = useMemo(
    () => linesForProject(laborEstimates, project.id),
    [laborEstimates, project.id],
  );
  const savedKey = saved
    .map((line) => `${line.id}:${line.role}:${line.hours}:${line.cost_rate}:${line.markup_percent}`)
    .join("|");
  const [draft, setDraft] = useState<ProjectLaborEstimate[]>(saved);
  const [dirty, setDirty] = useState(false);
  const [rolePickerKey, setRolePickerKey] = useState(0);
  const [customRole, setCustomRole] = useState("");

  useEffect(() => {
    if (!dirty) setDraft(saved);
  }, [savedKey, dirty, saved]);

  const roleOptions = useMemo(() => {
    const used = new Set(draft.map((line) => roleKey(line.role)));
    return getJobRoleOptions(settings, employees).filter((role) => !used.has(roleKey(role)));
  }, [settings, employees, draft]);

  const comparison = useMemo(
    () =>
      buildLaborComparison(
        draft.map((line, index) => ({ ...line, project_id: project.id, sort_order: index })),
        timeEntries,
        employees,
        project.id,
        settings.labor_rates,
      ),
    [draft, timeEntries, employees, project.id, settings.labor_rates],
  );
  const totals = useMemo(() => sumLaborComparison(comparison), [comparison]);
  const budget = resolvedBudgetHours(project, projects, laborEstimates);
  const changeOrders = isParentProject(project) ? getChangeOrdersForParent(projects, project.id) : [];

  const updateLine = (id: string, patch: Partial<ProjectLaborEstimate>) => {
    setDraft((current) => current.map((line) => (line.id === id ? { ...line, ...patch } : line)));
    setDirty(true);
  };

  const addRole = (role: string) => {
    const trimmed = role.trim();
    if (!trimmed || draft.some((line) => roleKey(line.role) === roleKey(trimmed))) return;
    const rate = snapshotRate(settings.labor_rates, trimmed);
    setDraft((current) => [
      ...current,
      {
        id: newId(),
        project_id: project.id,
        role: trimmed,
        hours: 0,
        cost_rate: rate.cost_rate,
        markup_percent: rate.markup_percent,
        sort_order: current.length,
      },
    ]);
    setDirty(true);
    setRolePickerKey((key) => key + 1);
    setCustomRole("");
  };

  const save = () => {
    replaceProjectLaborEstimates(
      project.id,
      draft.map((line, index) => ({
        ...line,
        project_id: project.id,
        role: line.role.trim(),
        hours: Number.isFinite(line.hours) ? Math.max(0, line.hours) : 0,
        cost_rate: Number.isFinite(line.cost_rate) ? Math.max(0, line.cost_rate) : 0,
        markup_percent: Number.isFinite(line.markup_percent) ? line.markup_percent : 0,
        sort_order: index,
      })),
    );
    setDirty(false);
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="p-4 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="text-base">Labor estimate</CardTitle>
              <CardDescription>
                Hours are estimated by job title. Cost and the client fee use the rate on each row.
                150% markup means the client rate is 2.5× cost. Overview budgeted hours uses this
                total.
              </CardDescription>
            </div>
            {canEdit && (
              <Button type="button" onClick={save} disabled={!dirty}>
                {dirty ? "Save estimate" : "Saved"}
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4 p-4 pt-0 sm:p-6 sm:pt-0">
          <TotalsStrip totals={totals} />

          {draft.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Add a role to estimate hours, internal cost, and the fee for this{" "}
              {isChangeOrder(project) ? "change order" : "job"}.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table className="min-w-[760px]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Role</TableHead>
                    <TableHead className="text-right">Hours</TableHead>
                    <TableHead className="text-right">Cost rate</TableHead>
                    <TableHead className="text-right">Cost</TableHead>
                    <TableHead className="text-right">Markup</TableHead>
                    <TableHead className="text-right">Client rate</TableHead>
                    <TableHead className="text-right">Fee</TableHead>
                    {canEdit && <TableHead />}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {draft.map((line) => (
                    <TableRow key={line.id}>
                      <TableCell className="font-medium">{line.role}</TableCell>
                      <TableCell className="text-right">
                        <Input
                          type="number"
                          min={0}
                          step="0.25"
                          disabled={!canEdit}
                          className="ml-auto h-8 w-24 text-right tabular-nums"
                          value={Number.isFinite(line.hours) ? line.hours : ""}
                          onChange={(event) =>
                            updateLine(line.id, { hours: event.target.valueAsNumber })
                          }
                        />
                      </TableCell>
                      <TableCell className="text-right">
                        <Input
                          type="number"
                          min={0}
                          step="0.01"
                          disabled={!canEdit}
                          className="ml-auto h-8 w-24 text-right tabular-nums"
                          value={Number.isFinite(line.cost_rate) ? line.cost_rate : ""}
                          onChange={(event) =>
                            updateLine(line.id, { cost_rate: event.target.valueAsNumber })
                          }
                        />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatLaborMoney(lineCost(line.hours, line.cost_rate))}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="ml-auto flex w-24 items-center justify-end gap-1">
                          <Input
                            type="number"
                            step="1"
                            disabled={!canEdit}
                            className="h-8 text-right tabular-nums"
                            value={Number.isFinite(line.markup_percent) ? line.markup_percent : ""}
                            onChange={(event) =>
                              updateLine(line.id, { markup_percent: event.target.valueAsNumber })
                            }
                          />
                          <span className="text-xs text-muted-foreground">%</span>
                        </div>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatLaborMoney(clientRate(line.cost_rate, line.markup_percent))}
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums">
                        {formatLaborMoney(lineFee(line.hours, line.cost_rate, line.markup_percent))}
                      </TableCell>
                      {canEdit && (
                        <TableCell className="text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="text-rose-700 hover:text-rose-800"
                            onClick={() => {
                              setDraft((current) => current.filter((item) => item.id !== line.id));
                              setDirty(true);
                            }}
                          >
                            Remove
                          </Button>
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                  <TableRow>
                    <TableCell className="font-semibold">Total</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {formatProjectHours(totals.estimatedHours)}
                    </TableCell>
                    <TableCell />
                    <TableCell className="text-right font-semibold tabular-nums">
                      {formatLaborMoney(totals.estimatedCost)}
                    </TableCell>
                    <TableCell />
                    <TableCell />
                    <TableCell className="text-right font-semibold tabular-nums">
                      {formatLaborMoney(totals.estimatedFee)}
                    </TableCell>
                    {canEdit && <TableCell />}
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          )}

          {canEdit && (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="space-y-1.5 sm:w-64">
                <Label>Add a role</Label>
                <Select key={rolePickerKey} onValueChange={(value) => addRole(value)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Choose a job title" />
                  </SelectTrigger>
                  <SelectContent>
                    {roleOptions.map((role) => (
                      <SelectItem key={role} value={role}>
                        {role}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-1 items-end gap-2">
                <Input
                  value={customRole}
                  placeholder="Or type a title"
                  onChange={(event) => setCustomRole(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addRole(customRole);
                    }
                  }}
                />
                <Button type="button" variant="outline" onClick={() => addRole(customRole)}>
                  Add
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="p-4 sm:p-6">
          <CardTitle className="text-base">Against timesheets</CardTitle>
          <CardDescription>
            Logged hours are added together by job title. A title that is not on this estimate still
            shows here so those hours are not lost.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0 sm:p-6 sm:pt-0">
          {comparison.length === 0 ? (
            <p className="px-4 pb-4 text-sm text-muted-foreground sm:px-0">
              No estimate and no timesheet hours on this {isChangeOrder(project) ? "change order" : "job"} yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table className="min-w-[720px]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Role</TableHead>
                    <TableHead className="text-right">Estimated</TableHead>
                    <TableHead className="text-right">Actual</TableHead>
                    <TableHead className="text-right">Remaining</TableHead>
                    <TableHead className="text-right">Est. cost</TableHead>
                    <TableHead className="text-right">Actual cost</TableHead>
                    <TableHead className="text-right">Est. fee</TableHead>
                    <TableHead className="text-right">Actual fee</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {comparison.map((row) => (
                    <TableRow key={roleKey(row.role)}>
                      <TableCell className="font-medium">
                        {row.role}
                        {!row.onEstimate && (
                          <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                            Not on this estimate
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatProjectHours(row.estimatedHours)}h
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatProjectHours(row.actualHours)}h
                      </TableCell>
                      <TableCell
                        className={`text-right tabular-nums ${row.remainingHours < 0 ? "font-medium text-red-600" : ""}`}
                      >
                        {formatProjectHours(row.remainingHours)}h
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatLaborMoney(row.estimatedCost)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatLaborMoney(row.actualCost)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatLaborMoney(row.estimatedFee)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatLaborMoney(row.actualFee)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {changeOrders.length > 0 && (
        <Card>
          <CardHeader className="p-4 sm:p-6">
            <CardTitle className="text-base">With change orders</CardTitle>
            <CardDescription>
              This job’s budgeted hours on Overview are {formatProjectHours(budget.base)}h from this
              estimate plus {formatProjectHours(budget.changeOrders)}h from change orders.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 px-4 pb-4 text-sm sm:px-6">
            {changeOrders.map((changeOrder) => {
              const hours = resolvedBudgetHours(changeOrder, projects, laborEstimates);
              return (
                <div key={changeOrder.id} className="flex items-center justify-between gap-3">
                  <Link
                    href={`/projects/${changeOrder.id}?tab=estimate`}
                    className="truncate text-emerald-700 hover:underline"
                  >
                    {changeOrder.project_name}
                  </Link>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {formatProjectHours(hours.base)}h
                    {hours.fromEstimate ? "" : " (project field)"}
                  </span>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

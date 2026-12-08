"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { differenceInCalendarDays, format, parseISO, startOfMonth, startOfWeek, subWeeks } from "date-fns";
import { Link2, Link2Off, Plus, Printer, Trash2 } from "lucide-react";

import {
  GanttSingleProjectChart,
  togglePhaseLinked,
  updatePhaseField,
} from "@/components/gantt/gantt-single-project-chart";
import { GanttPrintDialog } from "@/components/gantt/gantt-print-dialog";
import { ProjectGanttPrintBanner } from "@/components/projects/project-gantt-print-banner";
import { ProjectMilestonesCard } from "@/components/projects/project-milestones-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DateInput } from "@/components/ui/date-input";
import { Input } from "@/components/ui/input";
import { SearchableCombobox } from "@/components/ui/searchable-combobox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useScheduling } from "@/context/scheduling-context";
import { resolvedBudgetHours } from "@/lib/estimating/labor-estimate";
import { PhaseProgressBar } from "@/components/gantt/phase-progress-bar";
import {
  getProjectBudgetRollup,
  hasChangeOrderRollup,
  isParentProject,
} from "@/lib/change-orders";
import {
  buildPhaseHoursAllocation,
  computePhaseFeeBudget,
  computePhaseProgress,
  type PhaseProgress,
} from "@/lib/gantt/phase-progress";
import {
  addPhaseToSchedule,
  availablePhaseKeysToAdd,
  normalizePhaseKey,
  removePhaseFromSchedule,
} from "@/lib/gantt/phase-schedule";
import { phasesForProject, seedPhasesForProject } from "@/lib/gantt/seed-phases";
import type { GanttPrintLayout } from "@/lib/gantt/print-range";
import type { GanttZoom } from "@/lib/gantt/timeline";
import { visibleColumnCount } from "@/lib/gantt/timeline";
import { formatProjectAmount, formatProjectHours, getProjectDesignAmount } from "@/lib/project-format";
import type { Project, TimeEntry } from "@/types";
import { cn } from "@/lib/utils";

interface ProjectScheduleSectionProps {
  project: Project;
  timeEntries: TimeEntry[];
  canEdit: boolean;
}

function formatPhaseDate(value?: string): string {
  if (!value) return "—";
  try {
    return format(parseISO(value), "MMM d, yyyy");
  } catch {
    return value;
  }
}

function phaseWeeks(start?: string, end?: string): string {
  if (!start || !end) return "—";
  try {
    const days = differenceInCalendarDays(parseISO(end), parseISO(start)) + 1;
    return `${Math.max(1, Math.round(days / 7))}w`;
  } catch {
    return "—";
  }
}

export function ProjectScheduleSection({
  project,
  timeEntries,
  canEdit,
}: ProjectScheduleSectionProps) {
  const { projects, projectPhases, projectMilestones, laborEstimates, allocations, employees, replaceProjectPhases, replaceProjectMilestones, isLoading } =
    useScheduling();
  const seededRef = useRef(false);
  const [rangeStart, setRangeStart] = useState(() =>
    startOfWeek(subWeeks(new Date(), 2), { weekStartsOn: 1 }),
  );
  const [zoom, setZoom] = useState<GanttZoom>("weeks");
  const [printDialogOpen, setPrintDialogOpen] = useState(false);
  const [printLayout, setPrintLayout] = useState<GanttPrintLayout | null>(null);
  const visibleColumns = visibleColumnCount(zoom);

  useEffect(() => {
    const clearPrintLayout = () => setPrintLayout(null);
    window.addEventListener("afterprint", clearPrintLayout);
    return () => window.removeEventListener("afterprint", clearPrintLayout);
  }, []);

  const handleZoomChange = (next: GanttZoom) => {
    setZoom(next);
    setRangeStart(
      next === "months" ? startOfMonth(rangeStart) : startOfWeek(rangeStart, { weekStartsOn: 1 }),
    );
  };

  const handleGanttPrint = (layout: GanttPrintLayout) => {
    setPrintLayout(layout);
    setPrintDialogOpen(false);
    requestAnimationFrame(() => {
      window.print();
    });
  };

  const phases = useMemo(
    () => phasesForProject(projectPhases, project.id),
    [projectPhases, project.id],
  );
  const availablePhases = useMemo(
    () => availablePhaseKeysToAdd(project, phases),
    [project, phases],
  );
  const availablePhaseOptions = useMemo(
    () => availablePhases.map((phaseKey) => ({ value: phaseKey, label: phaseKey })),
    [availablePhases],
  );
  const phaseHoursByKey = useMemo(
    () => buildPhaseHoursAllocation(phases, timeEntries, project.id),
    [phases, timeEntries, project.id],
  );
  const totalPhaseBudgetHours = useMemo(
    () => phases.reduce((sum, phase) => sum + phase.budget_hours, 0),
    [phases],
  );
  const totalLoggedHours = useMemo(
    () =>
      phases.reduce(
        (sum, phase) => sum + (phaseHoursByKey.get(phase.phase_key) ?? 0),
        0,
      ),
    [phases, phaseHoursByKey],
  );
  const projectBudgetedHours = useMemo(() => {
    const budgetRollup = getProjectBudgetRollup(projects, project);
    const showRollup = isParentProject(project) && hasChangeOrderRollup(budgetRollup);
    const laborBudget = resolvedBudgetHours(project, projects, laborEstimates);
    return showRollup ? laborBudget.total : laborBudget.base;
  }, [projects, project, laborEstimates]);
  const scheduleTotals = useMemo(() => {
    let totalContract = 0;
    let totalContractUsed = 0;
    let hasContract = false;

    for (const phase of phases) {
      const logged = phaseHoursByKey.get(phase.phase_key) ?? 0;
      const progress = computePhaseProgress(phase, logged, project);
      const contract = computePhaseFeeBudget(phase, project);
      if (contract != null && contract > 0) {
        hasContract = true;
        totalContract += contract;
        totalContractUsed += progress.feeUsed ?? 0;
      }
    }

    const budgetRollup = getProjectBudgetRollup(projects, project);
    const showRollup = isParentProject(project) && hasChangeOrderRollup(budgetRollup);
    const projectContractAmount = showRollup
      ? budgetRollup.totalDesignAmount
      : getProjectDesignAmount(project);

    const hoursPercent =
      totalPhaseBudgetHours > 0
        ? Math.round((totalLoggedHours / totalPhaseBudgetHours) * 100)
        : 0;
    const contractPercent =
      totalContract > 0 ? Math.round((totalContractUsed / totalContract) * 100) : undefined;

    const totalProgress: PhaseProgress = {
      hoursUsed: totalLoggedHours,
      hoursBudget: totalPhaseBudgetHours,
      hoursPercent,
      feeBudget: hasContract ? Math.round(totalContract * 100) / 100 : undefined,
      feeUsed: hasContract ? Math.round(totalContractUsed * 100) / 100 : undefined,
      feePercent: contractPercent,
    };

    return { totalContract, projectContractAmount, totalProgress };
  }, [phases, phaseHoursByKey, project, projects, totalLoggedHours, totalPhaseBudgetHours]);
  const [phaseToAdd, setPhaseToAdd] = useState<string>("");

  useEffect(() => {
    if (isLoading || seededRef.current) return;
    if (phases.length > 0) {
      seededRef.current = true;
      return;
    }
    seededRef.current = true;
    const seeded = seedPhasesForProject(project);
    replaceProjectPhases(project.id, seeded);
  }, [isLoading, phases.length, project, replaceProjectPhases]);

  const handleCommit = (next: typeof phases) => {
    replaceProjectPhases(project.id, next);
  };

  const handleFieldChange = (
    phaseId: string,
    field: "start_date" | "end_date" | "budget_hours",
    value: string,
  ) => {
    handleCommit(updatePhaseField(phases, phaseId, field, value));
  };

  const handleToggleLinked = (phaseId: string, linked: boolean) => {
    handleCommit(togglePhaseLinked(phases, phaseId, linked));
  };

  const handleAddPhase = () => {
    const phaseKey = normalizePhaseKey(phaseToAdd);
    if (!phaseKey) return;
    if (phases.some((phase) => phase.phase_key.toLowerCase() === phaseKey.toLowerCase())) {
      return;
    }
    handleCommit(addPhaseToSchedule(project, phases, phaseKey));
    setPhaseToAdd("");
  };

  const handleRemovePhase = (phaseId: string) => {
    handleCommit(removePhaseFromSchedule(phases, phaseId));
  };

  return (
    <div className="project-schedule-print-root space-y-6">
      <ProjectGanttPrintBanner project={project} printLayout={printLayout} />

      <Card className="print:border-0 print:shadow-none">
        <CardHeader className="print:hidden">
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
            <div className="min-w-0">
              <CardTitle className="text-base">Schedule timeline</CardTitle>
              <p className="mt-1 hidden text-sm text-muted-foreground sm:block">
                Drag empty timeline space to move through earlier or later dates. Drag phase bars to
                adjust dates. Staffing lanes under each phase show who is scheduled from Team
                Scheduling. Milestone markers appear when milestones are set below.
              </p>
              <p className="mt-1 text-xs text-muted-foreground sm:hidden">
                Swipe the timeline sideways. Drag empty space to pan dates.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full shrink-0 sm:w-auto"
              onClick={() => setPrintDialogOpen(true)}
            >
              <Printer className="mr-2 h-4 w-4" />
              Print
            </Button>
          </div>
        </CardHeader>
        <CardContent className="print:p-0">
          <GanttSingleProjectChart
            project={project}
            projectPhases={projectPhases}
            projectMilestones={projectMilestones}
            timeEntries={timeEntries}
            allocations={allocations}
            employees={employees}
            canEdit={canEdit}
            rangeStart={rangeStart}
            onRangeStartChange={setRangeStart}
            zoom={zoom}
            onZoomChange={handleZoomChange}
            printLayout={printLayout}
            onCommitPhases={handleCommit}
          />
        </CardContent>
      </Card>

      <GanttPrintDialog
        open={printDialogOpen}
        onOpenChange={setPrintDialogOpen}
        rangeStart={rangeStart}
        columnCount={visibleColumns}
        zoom={zoom}
        onPrint={handleGanttPrint}
      />

      <div className="print:hidden">
      <ProjectMilestonesCard
        project={project}
        projectMilestones={projectMilestones}
        canEdit={canEdit}
        onCommit={(milestones) => replaceProjectMilestones(project.id, milestones)}
      />

      <Card>
        <CardHeader className="flex flex-col gap-3 space-y-0 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <CardTitle className="text-base">Phase schedule</CardTitle>
            <p className="mt-1 hidden text-sm text-muted-foreground sm:block">
              Add or remove phases and edit dates, budgets, and links in the table. Choose a
              standard phase from the list or type a custom name. Linked phases shift when a
              predecessor changes.
            </p>
            <p className="mt-1 text-xs text-muted-foreground sm:hidden">
              Edit dates, hours, and links for each phase.
            </p>
          </div>
          {canEdit && (
            <div className="flex w-full min-w-0 flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
              <SearchableCombobox
                options={availablePhaseOptions}
                value={phaseToAdd}
                onValueChange={setPhaseToAdd}
                placeholder="Choose or type phase…"
                searchPlaceholder="Search phases…"
                emptyMessage="No matching phases"
                customOptionLabel={(query) => `Add phase "${query}"`}
                className="w-full sm:w-[220px]"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full sm:w-auto"
                disabled={!normalizePhaseKey(phaseToAdd)}
                onClick={handleAddPhase}
              >
                <Plus className="mr-1 h-4 w-4" />
                Add
              </Button>
            </div>
          )}
        </CardHeader>
        <CardContent className="overflow-x-auto p-0 sm:p-0">
          {phases.length === 0 ? (
            <p className="px-4 pb-4 text-sm text-muted-foreground sm:px-6 sm:pb-6">
              No phases on this schedule yet.
              {canEdit ? " Choose a phase or type a custom name above and click Add." : ""}
            </p>
          ) : (
            <>
              <ul className="divide-y divide-slate-100 md:hidden">
                {phases.map((phase, index) => {
                  const logged = phaseHoursByKey.get(phase.phase_key) ?? 0;
                  const progress = computePhaseProgress(phase, logged, project);
                  return (
                    <li key={phase.id} className="space-y-3 px-4 py-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900">{phase.phase_key}</p>
                          <p className="text-xs text-muted-foreground">
                            {phaseWeeks(phase.start_date, phase.end_date)} ·{" "}
                            {formatProjectAmount(computePhaseFeeBudget(phase, project))}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {index === 0 ? null : (
                            <button
                              type="button"
                              disabled={!canEdit}
                              title={
                                phase.linked_to_previous
                                  ? "Linked to previous phase"
                                  : "Independent phase"
                              }
                              className={cn(
                                "inline-flex rounded p-1.5",
                                canEdit && "hover:bg-slate-100",
                                !canEdit && "opacity-50",
                              )}
                              onClick={() =>
                                handleToggleLinked(phase.id, !phase.linked_to_previous)
                              }
                            >
                              {phase.linked_to_previous ? (
                                <Link2 className="h-4 w-4 text-emerald-600" />
                              ) : (
                                <Link2Off className="h-4 w-4 text-muted-foreground" />
                              )}
                            </button>
                          )}
                          {canEdit ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-muted-foreground hover:text-destructive"
                              onClick={() => handleRemovePhase(phase.id)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          ) : null}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <p className="text-[11px] font-medium text-muted-foreground">Start</p>
                          {canEdit ? (
                            <DateInput
                              value={phase.start_date ?? ""}
                              onChange={(e) =>
                                handleFieldChange(phase.id, "start_date", e.target.value)
                              }
                            />
                          ) : (
                            <p className="text-sm tabular-nums">
                              {formatPhaseDate(phase.start_date)}
                            </p>
                          )}
                        </div>
                        <div className="space-y-1">
                          <p className="text-[11px] font-medium text-muted-foreground">End</p>
                          {canEdit ? (
                            <DateInput
                              value={phase.end_date ?? ""}
                              onChange={(e) =>
                                handleFieldChange(phase.id, "end_date", e.target.value)
                              }
                            />
                          ) : (
                            <p className="text-sm tabular-nums">
                              {formatPhaseDate(phase.end_date)}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-end justify-between gap-3">
                        <div className="space-y-1">
                          <p className="text-[11px] font-medium text-muted-foreground">
                            Budget hrs
                          </p>
                          {canEdit ? (
                            <Input
                              type="number"
                              min={0}
                              step={0.25}
                              value={phase.budget_hours}
                              className="h-8 w-24 text-right"
                              onChange={(e) =>
                                handleFieldChange(phase.id, "budget_hours", e.target.value)
                              }
                            />
                          ) : (
                            <p className="text-sm tabular-nums">
                              {formatProjectHours(phase.budget_hours)}
                            </p>
                          )}
                        </div>
                        <div className="min-w-0 flex-1 text-right">
                          <p className="text-[11px] text-muted-foreground">
                            Logged {formatProjectHours(logged)}h
                          </p>
                          <div className="mt-1">
                            <PhaseProgressBar progress={progress} compact />
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
                <li className="space-y-2 bg-slate-50/80 px-4 py-3">
                  <p className="text-sm font-semibold">Total</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="tabular-nums">
                      {formatProjectHours(totalPhaseBudgetHours)} /{" "}
                      {formatProjectHours(projectBudgetedHours)}h project
                    </span>
                    <span className="text-muted-foreground tabular-nums">
                      Logged {formatProjectHours(totalLoggedHours)}h
                    </span>
                  </div>
                  <PhaseProgressBar progress={scheduleTotals.totalProgress} compact />
                  <p className="text-xs tabular-nums text-muted-foreground">
                    Contract {formatProjectAmount(scheduleTotals.totalContract)}
                    {scheduleTotals.projectContractAmount != null &&
                    scheduleTotals.projectContractAmount > 0
                      ? ` / ${formatProjectAmount(scheduleTotals.projectContractAmount)} project`
                      : ""}
                  </p>
                </li>
              </ul>
              <div className="hidden md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Phase</TableHead>
                <TableHead className="min-w-[11rem]">Start</TableHead>
                <TableHead className="min-w-[11rem]">End</TableHead>
                <TableHead>Duration</TableHead>
                <TableHead className="text-right">Budget hrs</TableHead>
                <TableHead className="text-right">Logged</TableHead>
                <TableHead className="min-w-[120px]">Progress</TableHead>
                <TableHead className="text-right">Contract</TableHead>
                <TableHead className="w-10 text-center">Link</TableHead>
                {canEdit && <TableHead className="w-10" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {phases.map((phase, index) => {
                const logged = phaseHoursByKey.get(phase.phase_key) ?? 0;
                const progress = computePhaseProgress(phase, logged, project);
                return (
                  <TableRow key={phase.id}>
                    <TableCell className="font-medium">{phase.phase_key}</TableCell>
                    <TableCell className="whitespace-nowrap py-2">
                      {canEdit ? (
                        <DateInput
                          value={phase.start_date ?? ""}
                          onChange={(e) =>
                            handleFieldChange(phase.id, "start_date", e.target.value)
                          }
                        />
                      ) : (
                        <span className="text-sm tabular-nums">{formatPhaseDate(phase.start_date)}</span>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap py-2">
                      {canEdit ? (
                        <DateInput
                          value={phase.end_date ?? ""}
                          onChange={(e) =>
                            handleFieldChange(phase.id, "end_date", e.target.value)
                          }
                        />
                      ) : (
                        <span className="text-sm tabular-nums">{formatPhaseDate(phase.end_date)}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {phaseWeeks(phase.start_date, phase.end_date)}
                    </TableCell>
                    <TableCell className="text-right">
                      {canEdit ? (
                        <Input
                          type="number"
                          min={0}
                          step={0.25}
                          value={phase.budget_hours}
                          className="ml-auto h-8 w-20 text-right"
                          onChange={(e) =>
                            handleFieldChange(phase.id, "budget_hours", e.target.value)
                          }
                        />
                      ) : (
                        formatProjectHours(phase.budget_hours)
                      )}
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground">
                      {formatProjectHours(logged)}h
                    </TableCell>
                    <TableCell>
                      <PhaseProgressBar progress={progress} compact />
                      <p className="mt-1 text-[10px] tabular-nums text-muted-foreground">
                        {progress.hoursBudget > 0 ? `${progress.hoursPercent}%` : "—"}
                        {progress.feePercent != null ? ` · ${progress.feePercent}% contract` : ""}
                      </p>
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground">
                      {formatProjectAmount(computePhaseFeeBudget(phase, project))}
                    </TableCell>
                    <TableCell className="text-center">
                      {index === 0 ? (
                        <span className="text-xs text-muted-foreground">—</span>
                      ) : (
                        <button
                          type="button"
                          disabled={!canEdit}
                          title={
                            phase.linked_to_previous
                              ? "Linked to previous phase"
                              : "Independent phase"
                          }
                          className={cn(
                            "inline-flex rounded p-1",
                            canEdit && "hover:bg-slate-100",
                            !canEdit && "opacity-50",
                          )}
                          onClick={() =>
                            handleToggleLinked(phase.id, !phase.linked_to_previous)
                          }
                        >
                          {phase.linked_to_previous ? (
                            <Link2 className="h-4 w-4 text-emerald-600" />
                          ) : (
                            <Link2Off className="h-4 w-4 text-muted-foreground" />
                          )}
                        </button>
                      )}
                    </TableCell>
                    {canEdit && (
                      <TableCell>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          onClick={() => handleRemovePhase(phase.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
              <TableRow className="bg-slate-50/80 font-semibold hover:bg-slate-50/80">
                <TableCell>Total</TableCell>
                <TableCell colSpan={3} />
                <TableCell className="text-right">
                  <span className="tabular-nums">{formatProjectHours(totalPhaseBudgetHours)}</span>
                  <span className="font-normal text-muted-foreground">
                    {" "}
                    / {formatProjectHours(projectBudgetedHours)}h project
                  </span>
                  {Math.abs(totalPhaseBudgetHours - projectBudgetedHours) > 0.01 && (
                    <p className="mt-0.5 text-[10px] font-normal text-amber-700">
                      Phase total differs from project budget
                    </p>
                  )}
                </TableCell>
                <TableCell className="text-right font-normal text-muted-foreground">
                  {formatProjectHours(totalLoggedHours)}h
                </TableCell>
                <TableCell>
                  <PhaseProgressBar progress={scheduleTotals.totalProgress} compact />
                  <p className="mt-1 text-[10px] tabular-nums text-muted-foreground">
                    {scheduleTotals.totalProgress.hoursBudget > 0
                      ? `${scheduleTotals.totalProgress.hoursPercent}%`
                      : "—"}
                    {scheduleTotals.totalProgress.feePercent != null
                      ? ` · ${scheduleTotals.totalProgress.feePercent}% contract`
                      : ""}
                  </p>
                </TableCell>
                <TableCell className="text-right">
                  <span className="tabular-nums">
                    {formatProjectAmount(scheduleTotals.totalContract)}
                  </span>
                  {scheduleTotals.projectContractAmount != null &&
                    scheduleTotals.projectContractAmount > 0 && (
                      <span className="font-normal text-muted-foreground">
                        {" "}
                        / {formatProjectAmount(scheduleTotals.projectContractAmount)} project
                      </span>
                    )}
                  {scheduleTotals.projectContractAmount != null &&
                    scheduleTotals.projectContractAmount > 0 &&
                    Math.abs(scheduleTotals.totalContract - scheduleTotals.projectContractAmount) >
                      0.01 && (
                      <p className="mt-0.5 text-[10px] font-normal text-amber-700">
                        Phase total differs from project contract
                      </p>
                    )}
                </TableCell>
                <TableCell colSpan={canEdit ? 2 : 1} />
              </TableRow>
            </TableBody>
          </Table>
              </div>
            </>
          )}
        </CardContent>
      </Card>
      </div>
    </div>
  );
}

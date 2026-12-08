"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { ClientCrmLink } from "@/components/crm/client-crm-link";
import { AppPage } from "@/components/layout/app-page";
import { ScrollableTabsList } from "@/components/layout/scrollable-tabs-list";
import { ChangeOrdersSection } from "@/components/projects/change-orders-section";
import { ClientMeetingNotesSection } from "@/components/projects/client-meeting-notes-section";
import { ContractsSection } from "@/components/projects/contracts-section";
import { ProjectActualWorkSection } from "@/components/projects/project-actual-work-section";
import { ProjectDetailsCard } from "@/components/projects/project-details-card";
import { ProjectFormDialog } from "@/components/projects/project-form-dialog";
import { ProjectEstimateTab } from "@/components/projects/project-estimate-tab";
import { ProjectHandoffTab } from "@/components/projects/project-handoff-tab";
import { ProjectMergeDialog } from "@/components/projects/project-merge-dialog";
import { ProjectNotesSection } from "@/components/projects/project-notes-section";
import { ProjectScheduleSection } from "@/components/projects/project-schedule-section";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsTrigger } from "@/components/ui/tabs";
import { useScheduling } from "@/context/scheduling-context";
import { usePermissions } from "@/hooks/use-permissions";
import {
  getParentProject,
  getProjectBudgetRollup,
  getProjectHoursRollup,
  hasChangeOrderRollup,
  hasEstimateRollup,
  isChangeOrder,
  isParentProject,
} from "@/lib/change-orders";
import { resolvedBudgetHours } from "@/lib/estimating/labor-estimate";
import { formatProjectDepartment, formatProjectHours } from "@/lib/project-format";
import { getProjectActualHours } from "@/lib/utilization";

export default function ProjectDetailPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const projectId = params.id as string;
  const tabParam = searchParams.get("tab");
  const initialTab =
    tabParam === "schedule" || tabParam === "estimate" || tabParam === "handoff"
      ? tabParam
      : "overview";
  const {
    projects,
    estimates,
    employees,
    timeEntries,
    laborEstimates,
    getEmployeeById,
    deleteChangeOrder,
  } = useScheduling();
  const { permissions } = usePermissions();
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [mergeDialogOpen, setMergeDialogOpen] = useState(false);
  const [activeTab, setActiveTab] = useState(initialTab);

  const project = projects.find((p) => p.id === projectId);

  if (!project) {
    return (
      <AppPage>
        <p className="text-muted-foreground">Project not found.</p>
        <Button variant="ghost" asChild className="mt-2 px-0">
          <Link href="/projects">Back to projects</Link>
        </Button>
      </AppPage>
    );
  }

  const actual = getProjectActualHours(timeEntries, project.id);
  const budgetRollup = getProjectBudgetRollup(projects, project, estimates);
  const hoursRollup = getProjectHoursRollup(projects, project, timeEntries);
  const showHoursRollup = isParentProject(project) && hasChangeOrderRollup(budgetRollup);
  const showEstimateRollup = isParentProject(project) && hasEstimateRollup(budgetRollup);
  const laborBudget = resolvedBudgetHours(project, projects, laborEstimates);
  const budgetedHours = showHoursRollup ? laborBudget.total : laborBudget.base;
  const actualHours = showHoursRollup ? hoursRollup.totalActualHours : actual;
  const remaining = budgetedHours - actualHours;
  const percentUsed =
    budgetedHours > 0 ? Math.round((actualHours / budgetedHours) * 100) : 0;
  const lead = project.lead_employee_id ? getEmployeeById(project.lead_employee_id) : null;
  const leadEstimator = project.lead_estimator_id
    ? getEmployeeById(project.lead_estimator_id)
    : null;
  const parentProject = isChangeOrder(project) ? getParentProject(projects, project) : undefined;

  const handleDeleteChangeOrder = () => {
    if (
      !window.confirm(
        `Delete change order “${project.project_name}”? This cannot be undone.`,
      )
    ) {
      return;
    }
    const result = deleteChangeOrder(project.id);
    if (!result.ok) {
      window.alert(result.message);
      return;
    }
    router.push(parentProject ? `/projects/${parentProject.id}` : "/projects");
  };

  return (
    <AppPage className="space-y-4 md:space-y-6">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Button variant="outline" size="sm" asChild>
          <Link href="/projects">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Projects
          </Link>
        </Button>
      </div>

      <div className="min-w-0 print:hidden">
        <h1 className="text-xl font-bold break-words text-slate-900 sm:text-2xl">
          {project.project_name}
        </h1>
        <ClientCrmLink
          clientName={project.client_name}
          className="mt-1 text-sm text-muted-foreground hover:text-emerald-900 sm:text-base"
        />
        {parentProject && (
          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <span className="rounded-md bg-amber-100 px-2 py-0.5 font-medium text-amber-900">
              Change order
            </span>
            <span className="text-muted-foreground">
              for{" "}
              <Link
                href={`/projects/${parentProject.id}`}
                className="font-medium text-emerald-700 hover:underline"
              >
                {parentProject.project_name}
              </Link>
            </span>
          </p>
        )}
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="min-w-0">
        <ScrollableTabsList className="print:hidden">
          <TabsTrigger value="overview" className="shrink-0 px-3">
            Overview
          </TabsTrigger>
          <TabsTrigger value="schedule" className="shrink-0 px-3">
            Schedule
          </TabsTrigger>
          <TabsTrigger value="estimate" className="shrink-0 px-3">
            Estimate
          </TabsTrigger>
          <TabsTrigger value="handoff" className="shrink-0 px-3">
            Handoff
          </TabsTrigger>
        </ScrollableTabsList>

        <TabsContent value="overview" className="mt-4 space-y-4 sm:mt-6 sm:space-y-6 print:hidden">
          <div className="grid min-w-0 grid-cols-2 gap-2 sm:gap-4 lg:grid-cols-4">
            <Card>
              <CardHeader className="p-3 pb-1.5 sm:p-6 sm:pb-2">
                <CardTitle className="text-xs font-medium text-muted-foreground sm:text-sm">
                  Department
                </CardTitle>
              </CardHeader>
              <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">
                <p className="text-sm font-semibold sm:text-base">
                  {formatProjectDepartment(project.department)}
                </p>
                <p className="text-xs text-muted-foreground sm:text-sm">{project.phase}</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="p-3 pb-1.5 sm:p-6 sm:pb-2">
                <CardTitle className="text-xs font-medium text-muted-foreground sm:text-sm">
                  Budgeted hours
                </CardTitle>
              </CardHeader>
              <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">
                <p className="text-xl font-bold sm:text-2xl">
                  {formatProjectHours(budgetedHours)}h
                </p>
                {laborBudget.fromEstimate && (
                  <p className="text-[11px] text-muted-foreground sm:text-sm">From the estimate</p>
                )}
                {showHoursRollup && (
                  <p className="text-[11px] text-muted-foreground sm:text-sm">
                    {formatProjectHours(laborBudget.base)}h base +{" "}
                    {formatProjectHours(laborBudget.changeOrders)}h COs
                  </p>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="p-3 pb-1.5 sm:p-6 sm:pb-2">
                <CardTitle className="text-xs font-medium text-muted-foreground sm:text-sm">
                  Actual
                </CardTitle>
              </CardHeader>
              <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">
                <p className="text-xl font-bold sm:text-2xl">
                  {formatProjectHours(actualHours)}h
                </p>
                <p className="text-[11px] text-muted-foreground sm:text-sm">
                  {percentUsed}% of budget
                </p>
                {showHoursRollup && hoursRollup.changeOrderActualHours > 0 && (
                  <p className="text-[11px] text-muted-foreground sm:text-sm">
                    {formatProjectHours(hoursRollup.baseActualHours)}h base +{" "}
                    {formatProjectHours(hoursRollup.changeOrderActualHours)}h COs
                  </p>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="p-3 pb-1.5 sm:p-6 sm:pb-2">
                <CardTitle className="text-xs font-medium text-muted-foreground sm:text-sm">
                  Remaining
                </CardTitle>
              </CardHeader>
              <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">
                <p
                  className={`text-xl font-bold sm:text-2xl ${remaining < 0 ? "text-red-600" : ""}`}
                >
                  {formatProjectHours(remaining)}h
                </p>
              </CardContent>
            </Card>
          </div>

          <ProjectDetailsCard
            project={project}
            lead={lead}
            leadEstimator={leadEstimator}
            budgetRollup={showEstimateRollup || showHoursRollup ? budgetRollup : undefined}
            canEdit={permissions.editProjects}
            onEdit={() => setEditDialogOpen(true)}
            onMerge={
              permissions.deleteProjects ? () => setMergeDialogOpen(true) : undefined
            }
            onDelete={
              permissions.deleteProjects && isChangeOrder(project)
                ? handleDeleteChangeOrder
                : undefined
            }
          />

          {isParentProject(project) && (
            <div className="grid min-w-0 grid-cols-1 items-stretch gap-4 lg:grid-cols-3">
              <ContractsSection
                project={project}
                canEdit={permissions.editProjects}
                dense
              />
              <ChangeOrdersSection
                project={project}
                canEdit={permissions.editProjects}
                dense
              />
            </div>
          )}

          <ClientMeetingNotesSection project={project} />

          <ProjectNotesSection project={project} />

          <ProjectActualWorkSection
            projectId={project.id}
            timeEntries={timeEntries}
            employees={employees}
          />
        </TabsContent>

        <TabsContent value="schedule" className="mt-4 sm:mt-6">
          <ProjectScheduleSection
            project={project}
            timeEntries={timeEntries}
            canEdit={permissions.editProjects}
          />
        </TabsContent>

        <TabsContent value="estimate" className="mt-4 sm:mt-6">
          <ProjectEstimateTab
            project={project}
            projects={projects}
            canEdit={permissions.editProjects}
          />
        </TabsContent>

        <TabsContent value="handoff" className="mt-4 sm:mt-6">
          <ProjectHandoffTab project={project} projects={projects} estimates={estimates} />
        </TabsContent>
      </Tabs>

      {permissions.editProjects && (
        <ProjectFormDialog
          open={editDialogOpen}
          onOpenChange={setEditDialogOpen}
          project={project}
        />
      )}

      {permissions.deleteProjects && (
        <ProjectMergeDialog
          open={mergeDialogOpen}
          onOpenChange={setMergeDialogOpen}
          source={project}
          onMerged={(targetId) => router.replace(`/projects/${targetId}`)}
        />
      )}
    </AppPage>
  );
}

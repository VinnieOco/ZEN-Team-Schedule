"use client";

import { useState } from "react";

import { parseISO } from "date-fns";

import { AllocationFormDialog } from "@/components/scheduling/allocation-form-dialog";
import { CapacityAlerts } from "@/components/scheduling/capacity-alerts";
import { SchedulingFilters } from "@/components/scheduling/scheduling-filters";
import { SchedulingGrid } from "@/components/scheduling/scheduling-grid";
import { SchedulingGridSkeleton } from "@/components/scheduling/scheduling-grid-skeleton";
import { AvailabilityView } from "@/components/scheduling/availability-view";
import { ByProjectView } from "@/components/scheduling/by-project-view";
import { UtilizationView } from "@/components/scheduling/utilization-view";
import { WorkloadView } from "@/components/scheduling/workload-view";
import { SchedulingMemberBanner } from "@/components/scheduling/scheduling-member-banner";
import { useScheduling } from "@/context/scheduling-context";
import { usePermissions } from "@/hooks/use-permissions";
import {
  SchedulingHeader,
  type ScheduleCalendarView,
} from "@/components/scheduling/scheduling-header";
import { SchedulingMonthGrid } from "@/components/scheduling/scheduling-month-grid";
import { TeamSummaryBar } from "@/components/scheduling/team-summary-bar";
import { ScrollableTabsList } from "@/components/layout/scrollable-tabs-list";
import { schedulingViewSettings } from "@/lib/scheduling-view";
import {
  getMonthStart,
  isDateInMonth,
  isDateInThreeWeek,
  isDateInWeek,
} from "@/lib/week";
import { Tabs, TabsContent, TabsTrigger } from "@/components/ui/tabs";

export function SchedulingPageClient() {
  const { isLoading, selectedWeekStart, settings, filters, setWeek, setMonth } = useScheduling();
  const { canEditSchedule, linkedEmployeeId, permissions } = usePermissions();
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [defaultEmployeeId, setDefaultEmployeeId] = useState<string>();
  const [showFilters, setShowFilters] = useState(true);
  const [calendarView, setCalendarView] = useState<ScheduleCalendarView>("three_weeks");

  const revealAllocationDate = (allocationDate: string) => {
    const key = allocationDate.slice(0, 10);
    const date = parseISO(key);
    const viewSettings = schedulingViewSettings(settings, filters);
    if (calendarView === "month") {
      if (!isDateInMonth(key, getMonthStart(selectedWeekStart), viewSettings)) {
        setMonth(date);
      }
      return;
    }
    if (calendarView === "three_weeks") {
      if (!isDateInThreeWeek(key, selectedWeekStart, viewSettings)) setWeek(date);
      return;
    }
    if (!isDateInWeek(key, selectedWeekStart, viewSettings)) setWeek(date);
  };

  return (
    <div className="app-page min-w-0 max-w-full space-y-4 overflow-x-hidden p-4 md:space-y-6 md:p-6">
      <div className="space-y-4 border-b border-slate-200/80 pb-4 print:static print:border-0 print:pb-2 lg:sticky lg:top-0 lg:z-20 lg:-mx-6 lg:bg-white/95 lg:px-6 lg:pb-5 lg:backdrop-blur-md">
        <SchedulingHeader
          calendarView={calendarView}
          onCalendarViewChange={setCalendarView}
          canEditSchedule={canEditSchedule}
          onAddAllocation={() => {
            setDefaultEmployeeId(
              !permissions.editSchedulingForAnyone && linkedEmployeeId
                ? linkedEmployeeId
                : undefined,
            );
            setAddDialogOpen(true);
          }}
          onToggleFilters={() => setShowFilters((v) => !v)}
          filtersVisible={showFilters}
        />
        <SchedulingMemberBanner />
        <TeamSummaryBar calendarView={calendarView} />
      </div>
      <Tabs defaultValue="schedule" className="min-w-0">
        <ScrollableTabsList className="print:hidden">
          <TabsTrigger value="schedule" className="shrink-0 px-3">
            Schedule
          </TabsTrigger>
          <TabsTrigger value="workload" className="shrink-0 px-3">
            Workload
          </TabsTrigger>
          <TabsTrigger value="availability" className="shrink-0 px-3">
            Availability
          </TabsTrigger>
          <TabsTrigger value="by-project" className="shrink-0 px-3">
            By Project
          </TabsTrigger>
          <TabsTrigger value="utilization" className="shrink-0 px-3">
            Utilization
          </TabsTrigger>
        </ScrollableTabsList>
        <TabsContent value="schedule" className="mt-4 min-w-0 space-y-4 print:mt-2">
          {showFilters && (
            <div className="print:hidden">
              <SchedulingFilters showScheduledOnlyToggle />
            </div>
          )}
          {isLoading ? (
            <SchedulingGridSkeleton />
          ) : calendarView === "month" ? (
            <SchedulingMonthGrid onAllocationSaved={revealAllocationDate} />
          ) : (
            <SchedulingGrid
              period={calendarView === "three_weeks" ? "three_weeks" : "week"}
              onAddAllocation={() => setAddDialogOpen(true)}
              onAllocationSaved={revealAllocationDate}
            />
          )}
        </TabsContent>
        <TabsContent value="workload" className="mt-4 min-w-0 space-y-4">
          {showFilters && (
            <div className="print:hidden">
              <SchedulingFilters />
            </div>
          )}
          {isLoading ? <SchedulingGridSkeleton /> : <WorkloadView />}
        </TabsContent>
        <TabsContent value="availability" className="mt-4 min-w-0 space-y-4">
          {showFilters && (
            <div className="print:hidden">
              <SchedulingFilters />
            </div>
          )}
          {isLoading ? <SchedulingGridSkeleton /> : <AvailabilityView />}
        </TabsContent>
        <TabsContent value="by-project" className="mt-4 min-w-0 space-y-4">
          {showFilters && (
            <div className="print:hidden">
              <SchedulingFilters showScheduledOnlyToggle />
            </div>
          )}
          {isLoading ? (
            <SchedulingGridSkeleton />
          ) : (
            <ByProjectView
              calendarView={calendarView}
              onAllocationSaved={revealAllocationDate}
            />
          )}
        </TabsContent>
        <TabsContent value="utilization" className="mt-4 min-w-0 space-y-4">
          {isLoading ? <SchedulingGridSkeleton /> : <UtilizationView />}
        </TabsContent>
      </Tabs>
      <CapacityAlerts calendarView={calendarView} />
      <AllocationFormDialog
        open={addDialogOpen}
        onOpenChange={setAddDialogOpen}
        defaultEmployeeId={defaultEmployeeId}
        onSaved={revealAllocationDate}
      />
    </div>
  );
}

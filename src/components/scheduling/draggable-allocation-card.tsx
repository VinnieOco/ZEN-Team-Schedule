"use client";

import { useDraggable } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";

import { AllocationCard } from "@/components/scheduling/allocation-card";
import { cn } from "@/lib/utils";
import type { Allocation } from "@/types";

interface DraggableAllocationCardProps {
  allocation: Allocation;
  canEdit?: boolean;
  onEdit: (allocation: Allocation) => void;
}

export function DraggableAllocationCard({
  allocation,
  canEdit = true,
  onEdit,
}: DraggableAllocationCardProps) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: allocation.id,
    disabled: !canEdit,
    data: { type: "allocation", allocation },
  });

  const style = transform
    ? { transform: CSS.Translate.toString(transform), zIndex: isDragging ? 50 : undefined }
    : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn("relative flex gap-0.5", isDragging && "opacity-60")}
    >
      {canEdit && (
        <button
          type="button"
          className="mt-1 flex h-6 w-4 shrink-0 cursor-grab touch-none items-center justify-center rounded text-slate-400 hover:text-slate-600 active:cursor-grabbing print:hidden"
          aria-label="Drag to reschedule"
          {...listeners}
          {...attributes}
        >
          <GripVertical className="h-3.5 w-3.5 print:hidden" />
        </button>
      )}
      <div className="min-w-0 flex-1">
        <AllocationCard allocation={allocation} canEdit={canEdit} onEdit={onEdit} />
      </div>
    </div>
  );
}

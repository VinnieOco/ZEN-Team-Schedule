"use client";

import { useEffect, useMemo, useState } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useScheduling } from "@/context/scheduling-context";
import {
  clientRate,
  formatLaborMoney,
  rateForRole,
  roleKey,
  upsertLaborRate,
} from "@/lib/estimating/labor-estimate";
import { resolveJobRoles } from "@/lib/team-options";

interface LaborRatesCardProps {
  canEdit: boolean;
}

function RateInputs({
  role,
  costRate,
  markupPercent,
  canEdit,
  onCommit,
}: {
  role: string;
  costRate: number | null;
  markupPercent: number | null;
  canEdit: boolean;
  onCommit: (costRate: number, markupPercent: number) => void;
}) {
  const [cost, setCost] = useState(costRate == null ? "" : String(costRate));
  const [markup, setMarkup] = useState(markupPercent == null ? "" : String(markupPercent));

  useEffect(() => {
    setCost(costRate == null ? "" : String(costRate));
    setMarkup(markupPercent == null ? "" : String(markupPercent));
  }, [costRate, markupPercent, role]);

  const parsedCost = cost.trim() === "" ? 0 : Number(cost);
  const parsedMarkup = markup.trim() === "" ? 0 : Number(markup);
  const preview =
    Number.isFinite(parsedCost) && Number.isFinite(parsedMarkup)
      ? clientRate(parsedCost, parsedMarkup)
      : 0;

  const commit = () => {
    onCommit(
      Number.isFinite(parsedCost) ? parsedCost : 0,
      Number.isFinite(parsedMarkup) ? parsedMarkup : 0,
    );
  };

  return (
    <>
      <Input
        type="number"
        min={0}
        step="0.01"
        disabled={!canEdit}
        className="h-8 text-right tabular-nums"
        value={cost}
        aria-label={`${role} cost rate`}
        onChange={(event) => setCost(event.target.value)}
        onBlur={commit}
      />
      <Input
        type="number"
        step="1"
        disabled={!canEdit}
        className="h-8 text-right tabular-nums"
        value={markup}
        aria-label={`${role} markup percent`}
        onChange={(event) => setMarkup(event.target.value)}
        onBlur={commit}
      />
      <p className="text-right text-sm tabular-nums text-slate-700">{formatLaborMoney(preview)}</p>
    </>
  );
}

export function LaborRatesCard({ canEdit }: LaborRatesCardProps) {
  const { settings, updateSettings } = useScheduling();
  const roles = useMemo(() => {
    const list = [...resolveJobRoles(settings)];
    for (const rate of settings.labor_rates) {
      if (!list.some((role) => roleKey(role) === roleKey(rate.role))) list.push(rate.role);
    }
    return list;
  }, [settings]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Labor rates</CardTitle>
        <CardDescription>
          Cost rate and markup for each job title. A 150% markup sets the client rate to 2.5× cost.
          New estimate rows copy these rates. Changing a rate here does not rewrite estimates already
          saved on a project.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <div className="grid grid-cols-[minmax(0,1.4fr)_5.5rem_5.5rem_6.5rem] items-center gap-2 px-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          <span>Role</span>
          <span className="text-right">Cost</span>
          <span className="text-right">Markup %</span>
          <span className="text-right">Client rate</span>
        </div>
        <ul className="space-y-2">
          {roles.map((role) => {
            const rate = rateForRole(settings.labor_rates, role);
            return (
              <li
                key={roleKey(role)}
                className="grid grid-cols-[minmax(0,1.4fr)_5.5rem_5.5rem_6.5rem] items-center gap-2"
              >
                <span className="truncate text-sm font-medium text-slate-900">{role}</span>
                <RateInputs
                  role={role}
                  costRate={rate ? rate.cost_rate : null}
                  markupPercent={rate ? rate.markup_percent : null}
                  canEdit={canEdit}
                  onCommit={(costRate, markupPercent) =>
                    updateSettings({
                      labor_rates: upsertLaborRate(settings.labor_rates, {
                        role,
                        cost_rate: costRate,
                        markup_percent: markupPercent,
                      }),
                    })
                  }
                />
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

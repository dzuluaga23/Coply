"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { formatCOP, formatDateShort, todayISO } from "@/lib/format";
import type { FamilyGoal, GoalContribution } from "@/lib/types";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { toast } from "sonner";
import {
  CheckCircle2,
  MoreVertical,
  PlusCircle,
  Target,
  Trash2,
} from "lucide-react";

const COLORS = ["#0ea5e9", "#8b5cf6", "#16a34a", "#f59e0b", "#ef4444", "#ec4899"];

/** Días entre hoy y una fecha YYYY-MM-DD */
function daysUntil(iso: string): number {
  const toUTC = (s: string) => {
    const [y, m, d] = s.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toUTC(iso) - toUTC(todayISO())) / 86_400_000);
}

function deadlineLabel(iso: string): string {
  return new Intl.DateTimeFormat("es-CO", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(`${iso}T00:00:00`));
}

export function MetasClient({
  familyId,
  goals,
  contributions,
}: {
  familyId: string;
  goals: FamilyGoal[];
  contributions: GoalContribution[];
}) {
  const router = useRouter();
  const [contributing, setContributing] = useState<FamilyGoal | null>(null);

  const byGoal = new Map<string, GoalContribution[]>();
  for (const c of contributions) {
    const list = byGoal.get(c.goal_id) ?? [];
    list.push(c);
    byGoal.set(c.goal_id, list);
  }

  const totalSaved = contributions.reduce((s, c) => s + Number(c.amount), 0);
  const totalTarget = goals.reduce((s, g) => s + Number(g.target_amount), 0);
  const globalPct =
    totalTarget > 0 ? Math.min((totalSaved / totalTarget) * 100, 100) : 0;

  return (
    <div className="flex flex-1 flex-col gap-6 p-4 md:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Metas</h1>
          <p className="text-muted-foreground text-sm">
            La meta de la familia, con el aporte de cada uno
          </p>
        </div>
        <CreateGoalDialog familyId={familyId} />
      </div>

      {goals.length > 0 && (
        <Card>
          <CardContent className="space-y-2 py-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm font-medium">
                Ahorrado entre todas las metas:{" "}
                <span className="text-emerald-600">{formatCOP(totalSaved)}</span>{" "}
                <span className="text-muted-foreground">
                  de {formatCOP(totalTarget)}
                </span>
              </p>
              <span className="text-sm tabular-nums text-muted-foreground">
                {Math.round(globalPct)}%
              </span>
            </div>
            <Progress value={globalPct} className="h-2.5" />
          </CardContent>
        </Card>
      )}

      {goals.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center text-sm text-muted-foreground">
            <Target className="h-10 w-10 opacity-40" />
            <p>
              Aún no hay metas familiares.
              <br />
              Creen una juntos: unas vacaciones, un televisor, un colchón...
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {goals.map((goal) => (
            <GoalCard
              key={goal.id}
              goal={goal}
              contributions={byGoal.get(goal.id) ?? []}
              onContribute={() => setContributing(goal)}
            />
          ))}
        </div>
      )}

      {contributing && (
        <ContributeDialog
          goal={contributing}
          familyId={familyId}
          onClose={() => setContributing(null)}
        />
      )}
    </div>
  );
}

function GoalCard({
  goal,
  contributions,
  onContribute,
}: {
  goal: FamilyGoal;
  contributions: GoalContribution[];
  onContribute: () => void;
}) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const target = Number(goal.target_amount);
  const saved = contributions.reduce((s, c) => s + Number(c.amount), 0);
  const remaining = Math.max(target - saved, 0);
  const pct = target > 0 ? Math.min((saved / target) * 100, 100) : 0;
  const achieved = saved >= target;
  const daysLeft = goal.deadline ? daysUntil(goal.deadline) : null;
  const overdue = daysLeft !== null && daysLeft < 0 && !achieved;

  async function deleteGoal() {
    setDeleting(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("family_goals")
        .delete()
        .eq("id", goal.id);
      if (error) {
        toast.error("No se pudo borrar la meta.");
        return;
      }
      toast.success("Meta borrada");
      setConfirmOpen(false);
      router.refresh();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <CardTitle className="flex items-center gap-2 text-base">
              <span
                className="h-3 w-3 shrink-0 rounded-full"
                style={{ backgroundColor: goal.color }}
              />
              <span className="truncate">{goal.name}</span>
            </CardTitle>
            <CardDescription>
              {goal.deadline
                ? overdue
                  ? `La fecha pasó el ${deadlineLabel(goal.deadline)}`
                  : daysLeft === 0
                    ? `Meta para hoy (${deadlineLabel(goal.deadline)})`
                    : `Meta para el ${deadlineLabel(goal.deadline)}${
                        daysLeft !== null ? ` · faltan ${daysLeft} días` : ""
                      }`
                : "Sin fecha límite"}
            </CardDescription>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {achieved && (
              <span className="flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-600">
                <CheckCircle2 className="h-3.5 w-3.5" />
                ¡Lograda!
              </span>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground"
                  aria-label="Opciones de la meta"
                >
                  <MoreVertical className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => setConfirmOpen(true)}
                >
                  <Trash2 className="h-4 w-4" />
                  Borrar meta
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="font-semibold tabular-nums">
              {formatCOP(saved)}{" "}
              <span className="font-normal text-muted-foreground">
                de {formatCOP(target)}
              </span>
            </span>
            <span className="text-xs tabular-nums text-muted-foreground">
              {Math.round(pct)}%
            </span>
          </div>
          <Progress
            value={pct}
            className="h-2.5 [&>[data-slot=progress-indicator]]:bg-[var(--progress-color)]"
            style={
              {
                "--progress-color": achieved ? "#10b981" : goal.color,
              } as React.CSSProperties
            }
          />
          <p className="text-xs text-muted-foreground">
            {achieved
              ? `Sobraron ${formatCOP(saved - target)}`
              : `Faltan ${formatCOP(remaining)}`}
          </p>
        </div>

        <Button onClick={onContribute} size="sm" variant="outline" className="w-full">
          <PlusCircle className="h-4 w-4" />
          Aportar a la meta
        </Button>

        {contributions.length > 0 && (
          <ul className="divide-y border-t pt-1">
            {contributions.slice(0, 4).map((c) => (
              <li
                key={c.id}
                className="flex items-center justify-between gap-2 py-2 text-sm"
              >
                <span className="min-w-0 truncate">
                  {c.profile?.display_name ?? "Alguien"}
                  {c.note && (
                    <span className="text-muted-foreground"> · {c.note}</span>
                  )}
                  <span className="text-xs text-muted-foreground">
                    {" "}
                    · {formatDateShort(c.contributed_at)}
                  </span>
                </span>
                <span className="shrink-0 font-medium tabular-nums text-emerald-600">
                  +{formatCOP(Number(c.amount))}
                </span>
              </li>
            ))}
            {contributions.length > 4 && (
              <li className="py-2 text-xs text-muted-foreground">
                +{contributions.length - 4} aporte(s) más
              </li>
            )}
          </ul>
        )}
      </CardContent>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Borrar “{goal.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              Se borrarán también sus {contributions.length} aporte(s). Esta
              acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={deleteGoal}
              disabled={deleting}
              className="bg-red-600 text-white hover:bg-red-700"
            >
              {deleting ? "Borrando..." : "Borrar meta"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

function CreateGoalDialog({ familyId }: { familyId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [deadline, setDeadline] = useState("");
  const [color, setColor] = useState(COLORS[0]);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const value = Number(target.replace(/[^\d.]/g, "")) || 0;
    if (!name.trim()) {
      toast.error("Escribe el nombre de la meta.");
      return;
    }
    if (value <= 0) {
      toast.error("Escribe un monto válido.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { error } = await supabase.from("family_goals").insert({
        family_id: familyId,
        created_by: user.id,
        name: name.trim(),
        target_amount: value,
        deadline: deadline || null,
        color,
      });

      if (error) {
        toast.error("No se pudo crear la meta.");
        return;
      }

      toast.success("Meta creada 🎯");
      setOpen(false);
      setName("");
      setTarget("");
      setDeadline("");
      setColor(COLORS[0]);
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <PlusCircle />
          Nueva meta
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Nueva meta familiar</DialogTitle>
          <DialogDescription>
            Un objetivo de todos: cada quien puede ir aportando cuando pueda.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="g-name">¿Qué quieren lograr?</Label>
            <Input
              id="g-name"
              placeholder="Ej: Vacaciones en Cartagena"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
              required
              autoFocus
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="g-target">Monto meta</Label>
              <Input
                id="g-target"
                inputMode="numeric"
                placeholder="Ej: 2000000"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="g-deadline">Fecha (opcional)</Label>
              <Input
                id="g-deadline"
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Color</Label>
            <div className="flex gap-2">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`h-8 w-8 rounded-full transition-transform ${
                    color === c
                      ? "scale-110 ring-2 ring-foreground/40 ring-offset-2 ring-offset-background"
                      : "opacity-80 hover:opacity-100"
                  }`}
                  style={{ backgroundColor: c }}
                  aria-label={`Color ${c}`}
                />
              ))}
            </div>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={loading} className="w-full">
              {loading ? "Creando..." : "Crear meta"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ContributeDialog({
  goal,
  familyId,
  onClose,
}: {
  goal: FamilyGoal;
  familyId: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const value = Number(amount.replace(/[^\d.]/g, "")) || 0;
    if (value <= 0) {
      toast.error("Escribe un monto válido.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { error } = await supabase.from("goal_contributions").insert({
        goal_id: goal.id,
        family_id: familyId,
        created_by: user.id,
        amount: value,
        note: note.trim(),
        contributed_at: date,
      });

      if (error) {
        toast.error("No se pudo registrar el aporte.");
        return;
      }

      toast.success("Aporte registrado ✅");
      onClose();
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Aportar a “{goal.name}”</DialogTitle>
          <DialogDescription>
            Cada aporte suma para la meta de {formatCOP(Number(goal.target_amount))}.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="c-amount">¿Cuánto aportas?</Label>
            <Input
              id="c-amount"
              inputMode="numeric"
              placeholder="Ej: 150000"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
              className="text-lg"
              autoFocus
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="c-date">Fecha</Label>
            <Input
              id="c-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              max={todayISO()}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="c-note">Nota (opcional)</Label>
            <Input
              id="c-note"
              placeholder="Ej: De mi quincena"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={60}
            />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={loading} className="w-full">
              {loading ? "Registrando..." : "Registrar aporte"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

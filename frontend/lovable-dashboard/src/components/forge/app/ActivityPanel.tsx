import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MethodPill, StatusPill } from "../ui";
import { q } from "@/lib/api/queries";

export function ActivityPanel({ appId }: { appId: string }) {
  const [page, setPage] = useState(0);
  const ev = useQuery({ ...q.events(appId, page, 20), placeholderData: keepPreviousData });
  const d = ev.data;
  return (
    <div className="rounded-2xl border border-border bg-card">
      <Table>
        <TableHeader><TableRow><TableHead>Time</TableHead><TableHead>Route</TableHead><TableHead>State</TableHead><TableHead className="text-right">Status</TableHead><TableHead className="text-right">Latency</TableHead></TableRow></TableHeader>
        <TableBody>
          {d?.content.map((e) => (
            <TableRow key={e.id} className="font-mono text-xs">
              <TableCell className="text-muted-foreground">{new Date(e.requestedAt).toLocaleString()}</TableCell>
              <TableCell><span className="flex items-center gap-2"><MethodPill method={e.method} />/{e.routeKey}</span></TableCell>
              <TableCell><StatusPill status={e.state} /></TableCell>
              <TableCell className={`text-right ${(e.responseStatus ?? 0) >= 400 ? "text-destructive" : "text-success"}`}>{e.responseStatus ?? "—"}</TableCell>
              <TableCell className="text-right text-muted-foreground">{e.durationMs != null ? `${e.durationMs}ms` : "—"}</TableCell>
            </TableRow>
          ))}
          {d?.content.length === 0 && <TableRow><TableCell colSpan={5} className="py-10 text-center text-muted-foreground">No requests yet.</TableCell></TableRow>}
        </TableBody>
      </Table>
      <div className="flex items-center justify-between border-t border-border p-3 text-sm text-muted-foreground">
        <span>{d ? `${d.totalElements.toLocaleString()} events · page ${page + 1} of ${Math.max(1, d.totalPages)}` : "Loading…"}</span>
        <div className="flex gap-1">
          <Button size="icon" variant="ghost" aria-label="Previous page" disabled={page === 0} onClick={() => setPage((p) => p - 1)}><ChevronLeft className="size-4" /></Button>
          <Button size="icon" variant="ghost" aria-label="Next page" disabled={!d || page + 1 >= d.totalPages} onClick={() => setPage((p) => p + 1)}><ChevronRight className="size-4" /></Button>
        </div>
      </div>
    </div>
  );
}

import { useState } from "react";
import {
  flexRender, getCoreRowModel, getFilteredRowModel, getPaginationRowModel, getSortedRowModel, useReactTable,
  type ColumnDef, type RowSelectionState, type SortingState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { num } from "@/lib/format";
import { cn } from "@/lib/utils";
import { tr } from "@/lib/i18n";

export function selectColumn<T>(): ColumnDef<T> {
  return {
    id: "select",
    enableSorting: false,
    header: ({ table }) => (
      <Checkbox
        aria-label={tr("Chọn tất cả trên trang này", "Select everything on this page")}
        checked={table.getIsAllPageRowsSelected() ? true : table.getIsSomePageRowsSelected() ? "indeterminate" : false}
        onCheckedChange={(v) => table.toggleAllPageRowsSelected(!!v)}
      />
    ),
    cell: ({ row }) => (
      <Checkbox aria-label={tr("Chọn dòng này", "Select this row")} checked={row.getIsSelected()} onCheckedChange={(v) => row.toggleSelected(!!v)} onClick={(e) => e.stopPropagation()} />
    ),
    meta: { className: "w-10" },
  };
}

type Props<T> = {
  columns: ColumnDef<T, any>[];
  data: T[];
  getRowId: (row: T) => string;
  globalFilter?: string;
  selection?: RowSelectionState;
  onSelectionChange?: (s: RowSelectionState) => void;
  onRowClick?: (row: T) => void;
  empty: React.ReactNode;
  initialSort?: SortingState;
  pageSize?: number;
};

// Sorting, text filter, selection and paging in one place, so every admin table behaves the same.
export function DataTable<T>({ columns, data, getRowId, globalFilter, selection, onSelectionChange, onRowClick, empty, initialSort = [], pageSize = 25 }: Props<T>) {
  const [sorting, setSorting] = useState<SortingState>(initialSort);
  const table = useReactTable({
    data,
    columns,
    getRowId,
    state: { sorting, globalFilter, rowSelection: selection ?? {} },
    onSortingChange: setSorting,
    onRowSelectionChange: (u) => onSelectionChange?.(typeof u === "function" ? u(selection ?? {}) : u),
    enableRowSelection: !!onSelectionChange,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize } },
    autoResetPageIndex: false,
  });
  const rows = table.getRowModel().rows;
  const total = table.getFilteredRowModel().rows.length;
  const { pageIndex } = table.getState().pagination;

  return (
    <div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id} className="hover:bg-transparent">
                {hg.headers.map((h) => {
                  const sort = h.column.getIsSorted();
                  const meta = h.column.columnDef.meta as { className?: string } | undefined;
                  return (
                    <TableHead key={h.id} className={cn("h-9 text-xs text-muted-foreground", meta?.className)} aria-sort={sort ? (sort === "asc" ? "ascending" : "descending") : undefined}>
                      {h.isPlaceholder ? null : h.column.getCanSort() ? (
                        <button className="inline-flex items-center gap-1 hover:text-foreground" onClick={h.column.getToggleSortingHandler()}>
                          {flexRender(h.column.columnDef.header, h.getContext())}
                          {sort === "asc" ? <ArrowUp className="size-3" /> : sort === "desc" ? <ArrowDown className="size-3" /> : null}
                        </button>
                      ) : flexRender(h.column.columnDef.header, h.getContext())}
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {rows.length ? rows.map((row) => (
              <TableRow
                key={row.id}
                data-state={row.getIsSelected() ? "selected" : undefined}
                className={cn(onRowClick && "cursor-pointer")}
                onClick={onRowClick ? (e) => { if (!(e.target as HTMLElement).closest("button, a, [role=checkbox], [role=menuitem]")) onRowClick(row.original); } : undefined}
              >
                {row.getVisibleCells().map((c) => {
                  const meta = c.column.columnDef.meta as { className?: string } | undefined;
                  return <TableCell key={c.id} className={cn("py-2.5", meta?.className)}>{flexRender(c.column.columnDef.cell, c.getContext())}</TableCell>;
                })}
              </TableRow>
            )) : (
              <TableRow className="hover:bg-transparent"><TableCell colSpan={columns.length} className="p-0">{empty}</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      {total > pageSize && (
        <div className="flex items-center justify-end gap-3 border-t px-4 py-2 text-sm text-muted-foreground">
          <span className="tabular">{num(pageIndex * pageSize + 1)}–{num(Math.min(total, (pageIndex + 1) * pageSize))} / {num(total)}</span>
          <Button variant="outline" size="icon-sm" aria-label={tr("Trang trước", "Previous page")} disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}><ChevronLeft /></Button>
          <Button variant="outline" size="icon-sm" aria-label={tr("Trang sau", "Next page")} disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}><ChevronRight /></Button>
        </div>
      )}
    </div>
  );
}

"use client";

import {
  type Cell,
  flexRender,
  type Table as DataTable,
} from "@tanstack/react-table";
import * as React from "react";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

export interface CardField {
  /** The column shown on this line of the card. */
  column: string;
  /** Written before the value; left out when the value speaks for itself. */
  label?: string;
}

interface ResponsiveDataTableProps<T> {
  table: DataTable<T>;
  /** Shown instead of the rows when there are none. */
  empty: React.ReactNode;
  /** What a card shows under its title on a phone. Other columns are left out. */
  cardFields: readonly CardField[];
  /** Column used as the card title. */
  titleColumn?: string;
  /** Column holding the row menu, placed in the card's corner. */
  actionsColumn?: string;
  /** Extra classes for the head and body cells of a column. */
  columnClassName?: Record<string, string>;
}

const renderCell = <T,>(cell: Cell<T, unknown> | undefined) =>
  cell ? flexRender(cell.column.columnDef.cell, cell.getContext()) : null;

/**
 * One TanStack table, two layouts: a table from the `md` breakpoint up, and one
 * card per row below it, where a table would push its columns off screen. Both
 * use the same column definitions, so a cell is written once.
 */
export function ResponsiveDataTable<T>({
  table,
  empty,
  cardFields,
  titleColumn = "name",
  actionsColumn = "actions",
  columnClassName = {},
}: ResponsiveDataTableProps<T>) {
  const { rows } = table.getRowModel();

  return (
    <>
      <div className="hidden rounded-md border md:block">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead
                    key={header.id}
                    className={columnClassName[header.column.id]}
                  >
                    {header.isPlaceholder
                      ? null
                      : flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {rows.length ? (
              rows.map((row) => (
                <TableRow key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell
                      key={cell.id}
                      className={columnClassName[cell.column.id]}
                    >
                      {renderCell(cell)}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell
                  colSpan={table.getVisibleLeafColumns().length}
                  className="h-24 text-center"
                >
                  {empty}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {rows.length ? (
        <ul className="space-y-3 md:hidden">
          {rows.map((row) => {
            const cells = new Map(
              row.getVisibleCells().map((cell) => [cell.column.id, cell]),
            );
            return (
              // The cells carry the padding of a table row: drop it here.
              <li key={row.id} className="space-y-2 rounded-lg border p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 break-words text-base [&>div]:p-0">
                    {renderCell(cells.get(titleColumn))}
                  </div>
                  <div className="-mr-2 -mt-1 shrink-0 [&>div]:p-0">
                    {renderCell(cells.get(actionsColumn))}
                  </div>
                </div>
                {cardFields.map(({ column, label }) => (
                  <div
                    key={column}
                    className={cn(
                      "min-w-0 text-sm [&>div]:p-0",
                      label && "flex items-center justify-between gap-3",
                    )}
                  >
                    {label && (
                      <span className="text-muted-foreground">{label}</span>
                    )}
                    {renderCell(cells.get(column))}
                  </div>
                ))}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="rounded-lg border p-6 text-center text-sm md:hidden">
          {empty}
        </div>
      )}
    </>
  );
}

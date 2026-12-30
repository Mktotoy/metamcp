import {
  type ColumnDef,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ResponsiveDataTable } from "./responsive-data-table";

interface Row {
  name: string;
  state: string;
  secret: string;
}

const columns: ColumnDef<Row>[] = [
  { accessorKey: "name", header: "Name", cell: (c) => c.getValue() },
  { accessorKey: "state", header: "State", cell: (c) => c.getValue() },
  { accessorKey: "secret", header: "Secret", cell: (c) => c.getValue() },
  { id: "actions", header: "Actions", cell: () => "menu" },
];

function Harness({ data }: { data: Row[] }) {
  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });
  return (
    <ResponsiveDataTable
      table={table}
      empty="nothing here"
      cardFields={[{ column: "state", label: "State label" }]}
    />
  );
}

const render = (data: Row[]) => {
  const html = renderToStaticMarkup(<Harness data={data} />);
  const split = html.indexOf("</table>");
  return { table: html.slice(0, split), cards: html.slice(split) };
};

describe("ResponsiveDataTable", () => {
  it("shows every column in the table and the chosen ones on the card", () => {
    const { table, cards } = render([
      { name: "dex", state: "broken", secret: "details" },
    ]);
    for (const text of ["dex", "broken", "details", "menu"]) {
      expect(table).toContain(text);
    }
    for (const text of ["dex", "State label", "broken", "menu"]) {
      expect(cards).toContain(text);
    }
    expect(cards).not.toContain("details");
  });

  it("says so in both layouts when there is no row", () => {
    const { table, cards } = render([]);
    expect(table).toContain("nothing here");
    expect(cards).toContain("nothing here");
  });
});

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Table, TableMessage, Td, Th } from "./Table";

function sample(stack?: boolean) {
  return render(
    <Table label="Uji" stack={stack}>
      <thead>
        <tr>
          <Th>Nama</Th>
          <Th>Nilai</Th>
          <Th>
            <span className="sr-only">Aksi</span>
          </Th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <Td>Semen</Td>
          <Td>Rp 65.000</Td>
          <Td>
            <button type="button">Ubah</button>
          </Td>
        </tr>
        <TableMessage columns={3}>Kosong</TableMessage>
      </tbody>
    </Table>,
  );
}

describe("Table", () => {
  it("captions every cell with its column header for the phone card layout", () => {
    sample();
    expect(screen.getByRole("table")).toHaveAttribute("data-stack");
    expect(screen.getByText("Rp 65.000")).toHaveAttribute("data-label", "Nilai");
    expect(screen.getByText("Semen")).toHaveAttribute("data-label", "Nama");
  });

  it("leaves screen-reader-only headers and full-width messages uncaptioned", () => {
    sample();
    expect(screen.getByRole("button", { name: "Ubah" }).closest("td")).not.toHaveAttribute("data-label");
    expect(screen.getByText("Kosong")).not.toHaveAttribute("data-label");
  });

  it("keeps comparison tables as real tables when stacking is off", () => {
    sample(false);
    expect(screen.getByRole("table")).not.toHaveAttribute("data-stack");
    expect(screen.getByText("Rp 65.000")).not.toHaveAttribute("data-label");
  });
});

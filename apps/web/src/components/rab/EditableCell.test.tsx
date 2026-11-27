import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { EditableCell } from "./EditableCell";
import { quantityField, unitPriceField } from "./ItemFormDialog";

function cell(onSave = vi.fn(() => Promise.resolve()), lockedReason?: string) {
  render(
    <EditableCell
      value="120.0000"
      display="120 sak"
      label="Kuantitas Semen"
      field={quantityField}
      lockedReason={lockedReason}
      onSave={onSave}
    />,
  );
  return onSave;
}

describe("EditableCell", () => {
  it("opens with the stored value and saves the normalized number on Enter", async () => {
    const onSave = cell();
    fireEvent.click(screen.getByRole("button", { name: "Ubah Kuantitas Semen" }));
    const input = screen.getByRole("textbox", { name: "Kuantitas Semen" });
    expect(input).toHaveValue("120");

    fireEvent.change(input, { target: { value: "18,5" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => expect(onSave).toHaveBeenCalledWith("18.5"));
    expect(onSave).toHaveBeenCalledTimes(1);
    // Keyboard users land back on the cell they edited.
    await waitFor(() => expect(screen.getByRole("button", { name: "Ubah Kuantitas Semen" })).toHaveFocus());
  });

  it("cancels on Esc and does not save an unchanged value", () => {
    const onSave = cell();
    fireEvent.click(screen.getByRole("button", { name: /ubah/i }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "999" } });
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" });
    expect(screen.queryByRole("textbox")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /ubah/i }));
    fireEvent.blur(screen.getByRole("textbox"));
    expect(onSave).not.toHaveBeenCalled();
  });

  it("shows the validation message and keeps editing on bad input", () => {
    const onSave = cell();
    fireEvent.click(screen.getByRole("button", { name: /ubah/i }));
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "95.000" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(screen.getByRole("alert")).toHaveTextContent(/ambigu/);
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(onSave).not.toHaveBeenCalled();
  });

  it("shows the server's refusal next to the cell", async () => {
    cell(vi.fn(() => Promise.reject(new ApiError(409, { code: "version_conflict", message: "Item diubah pengguna lain.", details: null, request_id: null }))));
    fireEvent.click(screen.getByRole("button", { name: /ubah/i }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "5" } });
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });

    expect(await screen.findByRole("alert")).toHaveTextContent("Item diubah pengguna lain.");
    expect(screen.getByRole("textbox")).toBeInTheDocument();
  });

  it("explains why a catalog-linked price cannot be edited inline", () => {
    render(
      <EditableCell
        value="65000"
        display="Rp 65.000"
        label="Harga satuan Semen"
        field={unitPriceField}
        lockedReason="Harga dari katalog; ubah lewat tombol Ubah"
        onSave={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText(/harga dari katalog/i)).toBeInTheDocument();
  });
});

"use client";

import { PersonPicker, type PickedPerson } from "../../_components/person-picker";

interface Props {
  selected: PickedPerson | null;
  onSelect: (person: PickedPerson | null) => void;
}

export function HeadPicker({ selected, onSelect }: Readonly<Props>) {
  return (
    <PersonPicker
      inputId="dept-head" label="Department Head" selected={selected} onSelect={onSelect}
      emptyText="No head assigned" removeText="Remove head"
    />
  );
}

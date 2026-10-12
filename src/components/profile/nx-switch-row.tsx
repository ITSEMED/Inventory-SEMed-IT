/** แถวสวิตช์ของหน้าโปรไฟล์ (ธีม nx) — ทั้งแถวเป็นปุ่ม role="switch" พื้นที่กดสูง ≥56px */
export function NxSwitchRow({ checked, onToggle, label, desc, tag, disabled }: {
  checked: boolean;
  onToggle: () => void;
  label: string;
  desc?: string;
  /** ป้ายสั้นต่อท้ายชื่อ เช่น "ค่าเริ่มต้นของคุณ" */
  tag?: string;
  disabled?: boolean;
}) {
  return (
    <button type="button" className="nxme-sw" role="switch" aria-checked={checked} disabled={disabled} onClick={onToggle}>
      <span>
        <b>{label}{tag && <em>{tag}</em>}</b>
        {desc && <small>{desc}</small>}
      </span>
      <i aria-hidden="true" />
    </button>
  );
}

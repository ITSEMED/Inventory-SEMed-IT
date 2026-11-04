import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "./pm-public-nx.css";

export default function Loading() {
  return (
    <div className={nxFontVars}>
      <div className="nasx nxq-root" aria-busy="true">
        <div className="nxq">
          <div className="nxq-wrap">
            <div className="nxq-brand">
              <b>Information Technology</b>
              <span>กำลังเปิดข้อมูลของเครื่อง…</span>
            </div>
            <div className="nxq-sk">
              <span className="nx-sk h-28 max-w-md" />
              <span className="nx-sk h-64" />
              <span className="nx-sk h-40" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "./service-hub-nx.css";

export default function Loading() {
  return (
    <div className={nxFontVars}>
      <div className="nasx nxhb-root" aria-busy="true">
        <div className="nxhb">
          <div className="nxhb-wrap">
            <div className="nxhb-brand">
              <b>IT Services</b>
              <span>กำลังเปิดหน้ารับเรื่อง…</span>
            </div>
            <div className="nxhb-main">
              <div className="nxhb-lead">
                <span className="nx-sk nxhb-head h-24" />
                <span className="nx-sk nxhb-track h-14" />
              </div>
              <div className="nxhb-svc">
                <span className="nx-sk h-64" />
                <span className="nx-sk h-80" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
